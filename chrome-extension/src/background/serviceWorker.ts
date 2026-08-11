import { io, Socket } from "socket.io-client";
import { AuthState, SiteConfig } from "../shared/types";
import {
  DISPLAY_SELECTORS,
  DISMISS_SELECTORS,
  profileForType,
  DEFAULT_SETTINGS,
  buildSiteMarketUrl,
} from "../shared/selectors";
import { UserSettings } from "../shared/types";

const SERVER_URL = "https://unityhub.thecode18.com";
const API_URL = `${SERVER_URL}/api`;

// Domains auto-classified as skyPanel regardless of stored urlType
const SKY_PANEL_DOMAINS = ["skybet365.live", "sky24x7.co", "sky-exchange.com"];

function resolveUrlType(url: string, storedType?: string): string {
  try {
    const h = new URL(url).hostname;
    if (SKY_PANEL_DOMAINS.some((d) => h === d || h.endsWith("." + d)))
      return "skyPanel";
  } catch {}
  return storedType ?? "allPanel";
}

let socket: Socket | null = null;
let currentAuth: AuthState | null = null;

// ── Socket connection ─────────────────────────────────────────────────────────

function connectSocket(auth: AuthState) {
  // socket.active is true when connected OR auto-reconnecting — don't create a
  // second socket in that case, which would cause every signal to fire twice.
  if (socket?.active) return;

  socket = io(SERVER_URL, {
    auth: { token: auth.token },
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 5000,
    reconnectionAttempts: Infinity,
    timeout: 10000,
  });

  socket.on("connect", () => {
    currentAuth = auth;
    broadcastStatus(true);
    broadcastLog("Socket connected", "ok");
  });

  socket.on("disconnect", () => {
    broadcastStatus(false);
    broadcastLog("Socket disconnected", "error");
  });

  socket.on("signal_received", async (data: { signal: "up" | "down" }) => {
    broadcastLog(`Signal: ${data.signal.toUpperCase()}`, "info");
    await handleSignal(data.signal);
  });

  socket.on("connect_error", async (err) => {
    const isAuthErr = /auth|token|jwt|unauthorized/i.test(err.message);
    if (!isAuthErr || !auth.refreshToken) return;
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: auth.refreshToken }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const newAuth: AuthState = {
        ...auth,
        token: data.tokens.accessToken,
        refreshToken: data.tokens.refreshToken,
      };
      await chrome.storage.local.set({ auth: newAuth });
      disconnectSocket();
      connectSocket(newAuth);
    } catch { /* network error — keepAlive will retry */ }
  });

  socket.on("force_logout", () => {
    logout();
  });
}

function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

// ── Signal handling ───────────────────────────────────────────────────────────

async function handleSignal(direction: "up" | "down") {
  const { siteConfigs, userSettings } = (await chrome.storage.local.get([
    "siteConfigs",
    "userSettings",
  ])) as {
    siteConfigs?: SiteConfig[];
    userSettings?: UserSettings;
  };

  // Only act if signal direction matches user's configured direction
  const configuredDirection =
    userSettings?.direction ?? DEFAULT_SETTINGS.direction;
  if (direction !== configuredDirection) {
    broadcastLog(
      `Signal ${direction.toUpperCase()} ignored (set to ${configuredDirection.toUpperCase()})`,
      "info",
    );
    return;
  }

  if (!siteConfigs?.length) return;

  const activeSites = siteConfigs.filter((s) => s.active);
  if (!activeSites.length) return;

  const selectorKeys =
    userSettings?.selectorKeys ?? DEFAULT_SETTINGS.selectorKeys;
  const tabs = await chrome.tabs.query({});
  const processedHosts = new Set<string>();

  for (const tab of tabs) {
    if (!tab.id || !tab.url) continue;

    const matchingSite = activeSites.find((site) => {
      try {
        return tab.url!.includes(new URL(site.url).hostname);
      } catch {
        return false;
      }
    });

    if (!matchingSite) continue;

    // Skip login/auth pages — stake fill would land in password fields
    if (/\/(login|signin|sign-in|auth|register|signup|sign-up)(\?|#|\/|$)/i.test(tab.url!)) continue;

    const hostname = (() => {
      try {
        return new URL(matchingSite.url).hostname;
      } catch {
        return matchingSite.url;
      }
    })();
    if (processedHosts.has(hostname)) continue; // skip duplicate tabs for same site
    processedHosts.add(hostname);

    const profile = profileForType(
      resolveUrlType(matchingSite.url, matchingSite.urlType),
      selectorKeys,
    );
    broadcastLog(`Filling ${hostname} stake=${matchingSite.stake}`, "info");

    // Step 1: set target stake on window
    await chrome.scripting
      .executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        func: (stake: number) => {
          (window as any).__cricketTargetStake = stake;
        },
        args: [matchingSite.stake],
      })
      .catch(() => {});

    // Step 2: fill stake
    await chrome.scripting
      .executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        func: runFillOnce,
        args: [
          matchingSite.stake,
          profile.amountSelectors,
          profile.displaySelectors,
        ],
      })
      .catch((e) => {
        broadcastLog(`Fill error on ${hostname}: ${e?.message ?? e}`, "error");
      });

    // Step 2.5: if no stake input is visible the bet slip is closed —
    // click the first visible BACK (up) or LAY (down) odds cell to open it,
    // then wait for the panel animation and re-fill stake.
    const visResult = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: "MAIN",
      func: (amtSels: string[]) => {
        function isVis(el: Element) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return false;
          const s = window.getComputedStyle(el);
          return s.display !== "none" && s.visibility !== "hidden";
        }
        for (const sel of amtSels) {
          try {
            const els = document.querySelectorAll(sel);
            for (let i = 0; i < els.length; i++) if (isVis(els[i])) return true;
          } catch {}
        }
        return false;
      },
      args: [profile.amountSelectors],
    }).catch(() => null);

    const slipOpen = (visResult as any)?.[0]?.result as boolean | null;
    if (slipOpen === false) {
      broadcastLog(`Bet slip not open on ${hostname} — auto-clicking odds`, "info");
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        func: (dir: string) => {
          function isVis(el: Element) {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) return false;
            const s = window.getComputedStyle(el);
            return s.display !== "none" && s.visibility !== "hidden";
          }
          function hasNum(el: Element): boolean {
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
            let nd: Node | null;
            while ((nd = walker.nextNode())) {
              const p = nd.parentElement;
              const pc = (p?.getAttribute("class") || "").toLowerCase();
              if (pc.includes("volume") || pc.includes("stake") || p?.tagName === "SMALL") continue;
              const t = (nd.textContent ?? "").trim();
              if (/^\d{1,4}$/.test(t) && parseInt(t, 10) >= 1) return true;
              if (/^\d{1,4}\.\d+$/.test(t) && parseFloat(t) >= 1.01) return true;
            }
            return false;
          }
          const keys = dir === "up" ? ["back", "yes"] : ["lay", "no"];
          const all = document.querySelectorAll("[class]");
          for (let i = 0; i < all.length; i++) {
            const el = all[i] as HTMLElement;
            if (!isVis(el)) continue;
            const cls = (el.getAttribute("class") || "").toLowerCase();
            // Use \b word-boundary so "odds-yes-cell" and "back1" both match
            const ok = keys.some((k) => new RegExp(`\\b${k}\\b`).test(cls));
            if (!ok || /header/.test(cls) || cls.includes("disabled")) continue;
            if (!hasNum(el)) continue;
            const w = window as any;
            const tas = w.getAllAngularTestabilities?.();
            if (tas?.length && tas[0]._ngZone?.run) {
              tas[0]._ngZone.run(() => el.click());
            } else if (w.jQuery) {
              w.jQuery(el).trigger("click");
            } else {
              el.click();
            }
            return;
          }
        },
        args: [direction],
      }).catch(() => {});
      // Wait for bet slip panel to animate in, then re-fill stake
      await new Promise<void>((r) => setTimeout(r, 1500));
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        func: runFillOnce,
        args: [matchingSite.stake, profile.amountSelectors, profile.displaySelectors],
      }).catch(() => {});
    }

    // Step 3: trusted click
    const buttonSelectors =
      direction === "up"
        ? profile.upButtonSelectors
        : profile.downButtonSelectors;
    const tabIdCopy = tab.id!;
    const stakeCopy = matchingSite.stake;
    // Prevent signal's Place Bet click from triggering copy-bet on this tab
    copyBetInFlight.add(tabIdCopy);
    setTimeout(() => copyBetInFlight.delete(tabIdCopy), 15000);

    // Retry placing bet: bet slip may still be opening on copy sites.
    // Try every 800ms for up to 8 attempts (~6.4s window).
    const confirmSels = profile.confirmSelectors;
    let placed = false;
    const tryPlace = async (attempt: number) => {
      if (placed) return;
      const clicked = await trustedClickOnTab(
        tabIdCopy,
        buttonSelectors,
        profile.amountSelectors,
        stakeCopy,
      ).catch((e: any) => {
        broadcastLog(`Click error on ${hostname}: ${e?.message ?? e}`, "error");
        return false;
      });
      if (clicked) {
        placed = true;
        broadcastLog(`Placing bet on ${hostname} (${direction})`, "ok");
        if (confirmSels.length) {
          setTimeout(() => {
            chrome.scripting
              .executeScript({
                target: { tabId: tabIdCopy },
                world: "MAIN",
                func: (sels: string[]) => {
                  for (const sel of sels) {
                    const el = document.querySelector(sel);
                    if (el) {
                      (el as HTMLElement).click();
                      return;
                    }
                  }
                },
                args: [confirmSels],
              })
              .catch(() => {});
          }, 600);
        }
      } else if (attempt < 15) {
        broadcastLog(
          `Place Bet not ready on ${hostname}, retrying (${attempt}/15)…`,
          "info",
        );
        setTimeout(() => tryPlace(attempt + 1), 800);
      } else {
        broadcastLog(
          `Place Bet: button not found on ${hostname} after 15 attempts`,
          "error",
        );
      }
    };
    setTimeout(() => tryPlace(1), 800);
  }
}

// ── Automation: fill stake (injected into MAIN world) ─────────────────────────

function runFillOnce(
  stake: number,
  amountSelectors: string[],
  displaySelectors: string[],
) {
  function isVisible(el: Element) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  }

  function queryFirstMatch(selectors: string[]): Element | null {
    let fallback: Element | null = null;
    for (const sel of selectors) {
      const matches = document.querySelectorAll(sel);
      for (let j = 0; j < matches.length; j++) {
        if (isVisible(matches[j])) return matches[j];
        if (!fallback) fallback = matches[j];
      }
    }
    return fallback;
  }

  function setFieldValue(el: Element, value: number) {
    const strVal = String(value);
    if (el.tagName !== "INPUT" && el.tagName !== "TEXTAREA") {
      (el as HTMLElement).textContent = strVal;
      return;
    }
    const input = el as HTMLInputElement;
    try {
      const w = window as any;
      if (w.angular) {
        const ngModel = w.angular.element(el).controller("ngModel");
        if (ngModel) {
          ngModel.$setViewValue(strVal);
          ngModel.$render();
          return;
        }
      }
    } catch (_) {}
    try {
      const tas = (window as any).getAllAngularTestabilities?.();
      if (tas?.length && tas[0]._ngZone?.run) {
        tas[0]._ngZone.run(() => {
          const proto = Object.getPrototypeOf(input);
          const desc = Object.getOwnPropertyDescriptor(proto, "value");
          if (desc?.set) desc.set.call(input, strVal);
          else input.value = strVal;
        });
        return;
      }
    } catch (_) {}
    const proto = Object.getPrototypeOf(input);
    const desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (desc?.set) desc.set.call(input, strVal);
    else input.value = strVal;
  }

  const el = queryFirstMatch(amountSelectors);
  if (!el) return;

  const isInput = el.tagName === "INPUT" || el.tagName === "TEXTAREA";

  // For non-input stake displays (e.g. bsf111.com's <p> driven by a button numpad),
  // simulate numpad clicks instead of writing textContent — React state only updates
  // from real button clicks, not from direct DOM writes.
  if (!isInput) {
    const numPad = document.querySelector(".animate-fade-up .grid.grid-cols-3");
    if (numPad) {
      function isDigitStr(s: string) {
        if (!s || s.length === 0 || s.length > 2) return false;
        for (let c = 0; c < s.length; c++) {
          const code = s.charCodeAt(c);
          if (code < 48 || code > 57) return false;
        }
        return true;
      }
      const buttons = Array.from(numPad.querySelectorAll("button"));
      const digitMap: Record<string, HTMLElement> = {};
      for (const btn of buttons) {
        const t = (btn.textContent ?? "").replace(/\s/g, "");
        if (isDigitStr(t)) digitMap[t] = btn as HTMLElement;
      }
      // Click "C" to clear, then type each digit
      const clearBtn = buttons.find(b => (b.textContent ?? "").trim() === "C");
      if (clearBtn) (clearBtn as HTMLElement).click();
      const stakeStr = String(Math.round(stake));
      let allFound = true;
      for (const ch of stakeStr) { if (!digitMap[ch]) { allFound = false; break; } }
      if (allFound) {
        for (const ch of stakeStr) digitMap[ch].click();
        return;
      }
    }
  }

  setFieldValue(el, stake);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.dispatchEvent(new Event("keyup", { bubbles: true }));
  el.dispatchEvent(new Event("blur", { bubbles: true }));
  // jQuery-based sites (sky-exchange etc.) — trigger via $ if available
  try {
    const $ = (window as any).jQuery || (window as any).$;
    if ($) {
      $(el).val(String(stake)).trigger("keyup").trigger("change");
    }
  } catch (_) {}

  // Secondary fill — same selector loop, skip readonly/disabled and primary
  const hasMobilePlus = !!document.querySelector(
    ".mobile-input-plus.float-right",
  );
  for (const sel of amountSelectors) {
    const matches = document.querySelectorAll(sel);
    for (let j = 0; j < matches.length; j++) {
      const m = matches[j] as HTMLInputElement;
      if (m === el) continue;
      if (m.readOnly || m.disabled) continue;
      if (hasMobilePlus && !m.closest(".mobile-input-plus.float-right"))
        continue;
      // Skip rate/odds inputs — they carry a decimal step attribute (e.g. step="0.01")
      const mStep = parseFloat((m as HTMLInputElement).step ?? "");
      if (!isNaN(mStep) && mStep > 0 && mStep < 1) continue;
      const mIsInput = m.tagName === "INPUT" || m.tagName === "TEXTAREA";
      const mVal = mIsInput
        ? (m as HTMLInputElement).value
        : ((m as HTMLElement).textContent ?? "");
      if (mIsInput && mVal.trim() !== "" && mVal.trim() !== String(stake)) {
        const num = parseFloat(mVal.trim());
        if (!isNaN(num) && num > 1 && num < 300 && num % 1 !== 0) continue;
      }
      if (mVal.trim() !== String(stake)) {
        setFieldValue(m, stake);
        m.dispatchEvent(new Event("input", { bubbles: true }));
        m.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }
  }

  if (displaySelectors.length) {
    const disp = queryFirstMatch(displaySelectors);
    if (disp) (disp as HTMLElement).textContent = String(stake);
  }

  // Restart the watcher with the current selectors — clears any old watcher
  // that may have been started with a previous (stale) selector list.
  const w = window as any;
  if (w.__cricketExtWatcherInterval) {
    clearInterval(w.__cricketExtWatcherInterval);
  }
  w.__cricketTargetStake = stake;
  w.__cricketExtWatcherInterval = setInterval(() => {
    const target = w.__cricketTargetStake;
    if (!target) return;
    const field = queryFirstMatch(amountSelectors);
    if (!field) return;
    const fIsInput = field.tagName === "INPUT" || field.tagName === "TEXTAREA";
    const current = fIsInput
      ? (field as HTMLInputElement).value
      : ((field as HTMLElement).textContent ?? "");
    if (String(current).trim() === String(target)) return;
    setFieldValue(field, target);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }, 1000);
}

// ── Automation: auto-dismiss blocking modals (injected into MAIN world) ──────
// Watches for Rules/T&C/info overlays that appear on top of the bet slip and
// closes them automatically. Safe: targets only known modal containers, never
// the bet slip panel itself.

function runDismissWatcher(dismissSelectors: string[]) {
  const w = window as any;

  if (w.__cricketDismissObserver) {
    try { w.__cricketDismissObserver.disconnect(); } catch {}
  }

  function isVisible(el: Element): boolean {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const s = window.getComputedStyle(el);
    return s.display !== "none" && s.visibility !== "hidden" && s.opacity !== "0";
  }

  function tryDismiss() {
    // Pass 1: known selectors
    for (const sel of dismissSelectors) {
      try {
        const els = document.querySelectorAll(sel);
        for (let i = 0; i < els.length; i++) {
          if (isVisible(els[i])) {
            (els[i] as HTMLElement).click();
            return;
          }
        }
      } catch {}
    }

    // Pass 2: smart fallback — scan any visible dialog/modal overlay for a
    // close button positioned at the top-right corner or containing × text.
    const overlays = document.querySelectorAll(
      'ngb-modal-window, .MuiDialog-root, [role="dialog"], .modal.show'
    );
    for (let i = 0; i < overlays.length; i++) {
      const overlay = overlays[i] as HTMLElement;
      if (!isVisible(overlay)) continue;
      const oRect = overlay.getBoundingClientRect();
      const buttons = overlay.querySelectorAll("button");
      for (let j = 0; j < buttons.length; j++) {
        const btn = buttons[j] as HTMLElement;
        if (!isVisible(btn)) continue;
        const txt = (btn.textContent ?? "").trim();
        const label = (btn.getAttribute("aria-label") ?? "").toLowerCase();
        const isCloseText = /^[×✕xX]$/.test(txt) || label.includes("close");
        const bRect = btn.getBoundingClientRect();
        // Top-right corner heuristic: within 80px of right edge and 80px from top
        const isTopRight =
          bRect.right >= oRect.right - 80 && bRect.top <= oRect.top + 80;
        if (isCloseText || isTopRight) {
          btn.click();
          return;
        }
      }
    }
  }

  // Delay so MUI Dialog entrance animation finishes before we look for the button
  const debouncedDismiss = () => setTimeout(tryDismiss, 300);

  debouncedDismiss();

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.addedNodes.length) { debouncedDismiss(); break; }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  w.__cricketDismissObserver = observer;
}

// ── Automation: trusted click via chrome.debugger ────────────────────────────
// Uses CDP Input.dispatchMouseEvent so event.isTrusted === true in the page,
// bypassing anti-bot guards on cric777.co, nitinn247.com, allpanelexch9.co etc.
// Falls back to synthetic .click() if debugger attach fails (DevTools open).

// Returns true if a button was found and clicked, false if not found (caller can retry).
async function trustedClickOnTab(
  tabId: number,
  buttonSelectors: string[],
  amountSelectors: string[],
  stake: number,
): Promise<boolean> {
  // Step 0: dismiss any blocking modal (Rules/T&C popups) before attempting click
  await chrome.scripting
    .executeScript({
      target: { tabId },
      world: "MAIN",
      func: runDismissWatcher,
      args: [DISMISS_SELECTORS],
    })
    .catch(() => {});

  // Step 1: ensure stake + force-enable button via executeScript
  await chrome.scripting
    .executeScript({
      target: { tabId },
      world: "MAIN",
      func: (btnSels: string[], amtSels: string[], stakeVal: number) => {
        function isVisible(el: Element) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) return false;
          const s = window.getComputedStyle(el);
          return s.display !== "none" && s.visibility !== "hidden";
        }
        function queryFirst(sels: string[]): Element | null {
          for (const sel of sels) {
            const ms = document.querySelectorAll(sel);
            for (let i = 0; i < ms.length; i++) {
              if (isVisible(ms[i])) return ms[i];
            }
          }
          return null;
        }
        const stakeEl = queryFirst(amtSels) as HTMLInputElement | null;
        if (stakeEl) {
          const cur =
            stakeEl.tagName === "INPUT" || stakeEl.tagName === "TEXTAREA"
              ? stakeEl.value
              : ((stakeEl as HTMLElement).textContent ?? "");
          if (cur.trim() !== String(stakeVal)) {
            const proto = Object.getPrototypeOf(stakeEl);
            const desc = Object.getOwnPropertyDescriptor(proto, "value");
            if (desc?.set) desc.set.call(stakeEl, String(stakeVal));
            else stakeEl.value = String(stakeVal);
            stakeEl.dispatchEvent(new Event("input", { bubbles: true }));
            stakeEl.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }
        const btn = queryFirst(btnSels) as HTMLButtonElement | null;
        if (btn) {
          btn.disabled = false;
          btn.classList.remove("disabled", "disable");
        }
      },
      args: [buttonSelectors, amountSelectors, stake],
    })
    .catch(() => {});

  // Step 2: get button center coordinates — also verify nothing is covering it
  const posResult = await chrome.scripting
    .executeScript({
      target: { tabId },
      world: "MAIN",
      func: (btnSels: string[]) => {
        function isVisible(el: Element) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) return false;
          const s = window.getComputedStyle(el);
          return s.display !== "none" && s.visibility !== "hidden";
        }
        for (const sel of btnSels) {
          const ms = document.querySelectorAll(sel);
          for (let i = 0; i < ms.length; i++) {
            if (!isVisible(ms[i])) continue;
            const r = ms[i].getBoundingClientRect();
            const x = Math.round(r.left + r.width / 2);
            const y = Math.round(r.top + r.height / 2);
            // Check nothing is covering the button at click coordinates.
            // If a modal/overlay is on top, elementFromPoint returns the overlay
            // element — returning null here lets the retry loop wait for it to close.
            const top = document.elementFromPoint(x, y);
            if (top && !ms[i].contains(top) && top !== ms[i]) return null;
            return { x, y };
          }
        }
        return null;
      },
      args: [buttonSelectors],
    })
    .catch(() => null);

  const pos = (posResult as any)?.[0]?.result as {
    x: number;
    y: number;
  } | null;
  if (!pos) return false; // button not visible yet — caller can retry

  // Step 3: dispatch trusted mouse click via debugger
  try {
    await chrome.debugger.attach({ tabId }, "1.3");
    await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: pos.x,
      y: pos.y,
      button: "none",
      clickCount: 0,
      modifiers: 0,
    } as object);
    await new Promise((r) => setTimeout(r, 80));
    await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: pos.x,
      y: pos.y,
      button: "left",
      clickCount: 1,
      modifiers: 0,
    } as object);
    await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: pos.x,
      y: pos.y,
      button: "left",
      clickCount: 1,
      modifiers: 0,
    } as object);
    await chrome.debugger.detach({ tabId });
  } catch {
    // Fallback: synthetic click (e.g. DevTools already open on this tab)
    await chrome.scripting
      .executeScript({
        target: { tabId },
        world: "MAIN",
        func: (btnSels: string[]) => {
          function isVisible(el: Element) {
            const r = el.getBoundingClientRect();
            return !(r.width === 0 && r.height === 0);
          }
          try {
            const w = window as any;
            const tas = w.getAllAngularTestabilities?.();
            for (const sel of btnSels) {
              const ms = document.querySelectorAll(sel);
              for (let i = 0; i < ms.length; i++) {
                if (!isVisible(ms[i])) continue;
                const el = ms[i] as HTMLElement;
                if (tas?.length && tas[0]._ngZone?.run) {
                  tas[0]._ngZone.run(() => el.click());
                } else if (w.jQuery) {
                  w.jQuery(el).trigger("click");
                } else {
                  el.click();
                }
                return;
              }
            }
          } catch (_) {}
        },
        args: [buttonSelectors],
      })
      .catch(() => {});
  }
  return true; // button was found and click dispatched
}

// ── Fill watcher: start on tab load ──────────────────────────────────────────

async function startWatcherOnTab(tabId: number, tabUrl: string) {
  const { siteConfigs, userSettings } = (await chrome.storage.local.get([
    "siteConfigs",
    "userSettings",
  ])) as {
    siteConfigs?: SiteConfig[];
    userSettings?: UserSettings;
  };
  if (!siteConfigs?.length) return;

  const matchingSite = siteConfigs.find((site) => {
    try {
      return tabUrl.includes(new URL(site.url).hostname);
    } catch {
      return false;
    }
  });

  if (!matchingSite || !matchingSite.active) return;

  const host = (() => {
    try {
      return new URL(matchingSite.url).hostname;
    } catch {
      return matchingSite.url;
    }
  })();
  const selectorKeys =
    userSettings?.selectorKeys ?? DEFAULT_SETTINGS.selectorKeys;
  const profile = profileForType(
    matchingSite.urlType ?? "allPanel",
    selectorKeys,
  );
  broadcastLog(`Watcher injected: ${host}`, "info");

  await chrome.scripting
    .executeScript({
      target: { tabId },
      world: "MAIN",
      func: runFillOnce,
      args: [
        matchingSite.stake,
        profile.amountSelectors,
        profile.displaySelectors,
      ],
    })
    .catch(() => {});

  await chrome.scripting
    .executeScript({
      target: { tabId },
      world: "MAIN",
      func: runDismissWatcher,
      args: [DISMISS_SELECTORS],
    })
    .catch(() => {});
}

// ── Copy-bet: unified BetOption matching engine ───────────────────────────────
// Injected into MAIN world. No section detection, no market-type branching.
// Scans every clickable button on the page, scores each against the source
// BetOption (name 70% + side 20% + odds 10%), returns the highest match.

function findMarketOddsTarget(
  srcName: string,
  srcSide: "BACK" | "LAY",
  srcOdds: string,
):
  | {
      ok: true;
      x: number;
      y: number;
      matchedName: string;
      matchedSide: string;
      matchedOdds: string;
      matchedScore: number;
      candidates: Array<{
        name: string;
        side: string;
        odds: string;
        nameSim: number;
        sideSim: number;
        oddsSim: number;
        total: number;
      }>;
    }
  | {
      ok: false;
      bestName: string;
      bestScore: number;
      candidates: Array<{
        name: string;
        side: string;
        odds: string;
        nameSim: number;
        sideSim: number;
        oddsSim: number;
        total: number;
      }>;
      rawCount: number;
      namedCount: number;
      noNameSample: Array<{ cls: string; odds: string; html: string }>;
      noIsBetSample: Array<{ cls: string; odds: string }>;
    } {
  // ── Inner helpers (all defined here — this function runs in MAIN world) ──────

  function normName(s: string): string {
    return s
      .toLowerCase()
      .replace(/[-/]\s*100\b/g, "")
      .replace(/\bnormal\b/gi, "")
      .replace(/\bmin\s*:\s*\S+/g, "")
      .replace(/\bmax\s*:\s*\S+/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function diceSim(a: string, b: string): number {
    if (a === b) return 1.0;
    if (a.length < 2 || b.length < 2) return 0;
    const bigrams = (str: string) => {
      const m = new Map<string, number>();
      for (let i = 0; i < str.length - 1; i++) {
        const bg = str.slice(i, i + 2);
        m.set(bg, (m.get(bg) ?? 0) + 1);
      }
      return m;
    };
    const am = bigrams(a),
      bm = bigrams(b);
    let inter = 0;
    am.forEach((cnt, bg) => {
      inter += Math.min(cnt, bm.get(bg) ?? 0);
    });
    return (2 * inter) / (a.length - 1 + b.length - 1);
  }

  // Extract numeric odds from an element (integer or decimal), skipping volume/stake.
  function getOdds(el: Element): string {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const p = node.parentElement;
      const pCls = (p?.getAttribute("class") || "").toLowerCase();
      if (
        pCls.includes("volume") ||
        pCls.includes("stake") ||
        p?.tagName === "SMALL"
      )
        continue;
      const t = (node.textContent ?? "").trim();
      if (/^\d{1,4}$/.test(t) && parseInt(t) >= 1) return t;
      if (/^\d{1,4}\.\d+$/.test(t) && parseFloat(t) >= 1.01) return t;
    }
    return "";
  }

  function isBetBtn(el: Element): boolean {
    const cls = (el.getAttribute("class") || "").toLowerCase();
    if (/\bheader\b/.test(cls)) return false;
    // Match standalone back/lay/yes/no AND numbered variants (back1, back2, back3, lay1 etc.)
    // used by Match Odds 3-price columns on many exchange sites.
    const hasBetCls =
      /\b(back|lay|yes|no)\b/.test(cls) || /\b(back|lay)\d+\b/.test(cls);
    return hasBetCls && !!getOdds(el);
  }

  function getSide(el: Element): "BACK" | "LAY" | null {
    const cls = (el.getAttribute("class") || "").toLowerCase();
    if (/\b(back|yes)\b/.test(cls) || /\bback\d+\b/.test(cls)) return "BACK";
    if (/\b(lay|no)\b/.test(cls) || /\blay\d+\b/.test(cls)) return "LAY";
    return null;
  }

  // Walk up from a button to find its nearest descriptive label (runner/market name).
  function extractName(btn: HTMLElement): string {
    const NAME_SELS = [
      ".market-nation-name",
      ".nation-name",
      ".runner-name",
      ".selection-name",
      '[class*="nation-name"]',
      '[class*="runner-name"]',
    ];

    // Only treat back/lay/yes/no as "betting class" when they are standalone space-separated
    // tokens — NOT when embedded in compound names like "back-section" or "nation-back-odd".
    // Word-boundary regex (\bback\b) matches hyphens too, causing runner names inside
    // containers like "back-section" to be falsely skipped.
    function hasBettingToken(cls: string): boolean {
      return cls.split(/\s+/).some((c) => /^(back|lay|yes|no)$/.test(c));
    }

    function getText(container: Element): string {
      const walker = document.createTreeWalker(
        container,
        NodeFilter.SHOW_TEXT,
        null,
      );
      let node: Node | null;
      while ((node = walker.nextNode())) {
        let p = node.parentElement;
        let skip = false;
        while (p && p !== container) {
          const cls = (p.getAttribute("class") || "").toLowerCase();
          if (hasBettingToken(cls)) {
            skip = true;
            break;
          }
          if (/\b(market-odd|market-volume|volume|stake|price)\b/.test(cls)) {
            skip = true;
            break;
          }
          if (p.tagName === "SMALL") {
            skip = true;
            break;
          }
          p = p.parentElement;
        }
        if (skip) continue;
        const t = (node.textContent ?? "").trim();
        if (
          /\b[a-zA-Z]{4,}\b/.test(t) &&
          !/^(back|lay|yes|no|min|max|cash|out|cashout)$/i.test(t)
        ) {
          return t;
        }
      }
      return "";
    }

    let anc: HTMLElement | null = btn.parentElement;
    for (
      let d = 0;
      d < 12 && anc && anc !== document.body;
      d++, anc = anc.parentElement
    ) {
      // At narrow ancestor depths (row level), try dedicated name selectors first.
      // Capped at d≤4 to avoid wide-level false-positives where one querySelector
      // call could match a runner from a different market row.
      if (d <= 4) {
        for (const sel of NAME_SELS) {
          try {
            const nameEl = anc.querySelector(sel) as HTMLElement | null;
            if (!nameEl || btn.contains(nameEl) || nameEl === btn) continue;
            const nCls = (nameEl.getAttribute("class") || "").toLowerCase();
            if (hasBettingToken(nCls)) continue;
            const text = (nameEl.textContent ?? "").trim().replace(/\s+/g, " ");
            if (
              text &&
              /\b[a-zA-Z]{4,}\b/.test(text) &&
              !/^(back|lay|yes|no|min|max|cash|out)$/i.test(text)
            ) {
              return normName(text);
            }
          } catch {}
        }
      }
      // Fallback: text walk using token-based betting class detection
      const text = getText(anc);
      if (text) return normName(text);
    }
    return "";
  }

  // Relative odds similarity: 1.78 vs 1.79 → ~99%; 78 vs 82 → ~95%; 78 vs 39 → ~50%
  function oddsScore(a: string, b: string): number {
    const na = parseFloat(a),
      nb = parseFloat(b);
    if (isNaN(na) || isNaN(nb)) return 0;
    const mx = Math.max(na, nb);
    if (mx === 0) return 1;
    return Math.max(0, 1 - Math.abs(na - nb) / mx);
  }

  // Scroll element into view, mark with data-cext, return center viewport coords.
  function cellCenter(el: Element): { x: number; y: number } {
    el.scrollIntoView({
      block: "nearest",
      behavior: "instant" as ScrollBehavior,
    });
    const r = (el as HTMLElement).getBoundingClientRect();
    document
      .querySelectorAll("[data-cext]")
      .forEach((e) => e.removeAttribute("data-cext"));
    (el as HTMLElement).setAttribute("data-cext", "1");
    return {
      x: Math.round(r.left + r.width / 2),
      y: Math.round(r.top + r.height / 2),
    };
  }

  // ── Scan every bet button on the page ────────────────────────────────────────
  const normSrc = normName(srcName);
  const rawQuery = Array.from(
    document.querySelectorAll<Element>(
      '[class*="back"],[class*="lay"],[class*="yes"],[class*="no"]',
    ),
  );
  const rawWithOdds = rawQuery.filter((el) => !!getOdds(el));
  const allBtns = rawWithOdds.filter(isBetBtn) as HTMLElement[];
  // Buttons that have odds but fail isBetBtn — reveals non-standard class names
  const noIsBetSample = rawWithOdds
    .filter((el) => !isBetBtn(el))
    .slice(0, 5)
    .map((el) => ({
      cls: (el.getAttribute("class") || "").slice(0, 80),
      odds: getOdds(el),
    }));

  // Match Odds pages use either the runner name ("West Indies") or the full
  // match title ("West Indies v Pakistan") depending on the site's DOM structure.
  // To handle both directions (nitinn247→royaleexch AND royaleexch→nitinn247),
  // decompose BOTH the source and the candidate on " v " and take the best
  // pairwise similarity. Odds then break the tie when multiple runners score 100%.
  const normSrcParts = normSrc
    .split(/\s+v(?:s)?\s+/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);

  function nameSimFor(normCandName: string): number {
    const direct = diceSim(normSrc, normCandName);
    let best = direct;

    // src is a match title → compare each src component against the candidate
    if (normSrcParts.length >= 2) {
      best = Math.max(
        best,
        ...normSrcParts.map((p) => diceSim(p, normCandName)),
      );
    }

    // candidate is a match title → compare src against each candidate component
    const candParts = normCandName
      .split(/\s+v(?:s)?\s+/i)
      .map((s) => s.trim())
      .filter((s) => s.length >= 3);
    if (candParts.length >= 2) {
      best = Math.max(best, ...candParts.map((p) => diceSim(normSrc, p)));
      // Also try src components vs candidate components (both are match titles)
      if (normSrcParts.length >= 2) {
        for (const sp of normSrcParts)
          for (const cp of candParts) best = Math.max(best, diceSim(sp, cp));
      }
    }

    return best;
  }

  // ── Build candidate list ─────────────────────────────────────────────────────
  type Cand = {
    el: HTMLElement;
    name: string;
    side: "BACK" | "LAY";
    odds: string;
    nameSim: number;
    sideSim: number;
    oddsSim: number;
    total: number;
  };
  const candidates: Cand[] = [];
  // Track buttons that pass isBetBtn but have no extractable name (for diagnostics)
  const noNameSample: Array<{ cls: string; odds: string; html: string }> = [];

  for (const btn of allBtns) {
    const side = getSide(btn);
    if (!side) continue;
    const odds = getOdds(btn);
    if (!odds) continue;
    const name = extractName(btn);
    if (!name) {
      if (noNameSample.length < 5) {
        noNameSample.push({
          cls: (btn.getAttribute("class") || "").slice(0, 80),
          odds,
          html: btn.outerHTML.slice(0, 200),
        });
      }
      continue;
    }

    const nameSim = nameSimFor(normName(name));
    const sideSim = srcSide === side ? 1.0 : 0.0;
    const oddsS = oddsScore(srcOdds, odds);
    const total = nameSim * 0.7 + sideSim * 0.2 + oddsS * 0.1;
    candidates.push({
      el: btn,
      name,
      side,
      odds,
      nameSim,
      sideSim,
      oddsSim: oddsS,
      total,
    });
  }

  // Sort highest score first
  candidates.sort((a, b) => b.total - a.total);

  // Serializable top-10 summaries for logging (elements can't cross the boundary)
  const candLog = candidates.slice(0, 10).map((c) => ({
    name: c.name,
    side: c.side,
    odds: c.odds,
    nameSim: Math.round(c.nameSim * 100),
    sideSim: Math.round(c.sideSim * 100),
    oddsSim: Math.round(c.oddsSim * 100),
    total: Math.round(c.total * 100),
  }));

  const best = candidates[0];

  if (!best || best.total < 0.9) {
    return {
      ok: false,
      bestName: best?.name ?? "NONE",
      bestScore: Math.round((best?.total ?? 0) * 100),
      candidates: candLog,
      rawCount: rawWithOdds.length,
      namedCount: candidates.length,
      noNameSample,
      noIsBetSample,
    };
  }

  const coords = cellCenter(best.el);
  return {
    ok: true,
    x: coords.x,
    y: coords.y,
    matchedName: best.name,
    matchedSide: best.side,
    matchedOdds: best.odds,
    matchedScore: Math.round(best.total * 100),
    candidates: candLog,
  };
}

// ── Copy-bet: loop prevention ─────────────────────────────────────────────────
const copyBetInFlight = new Set<number>();

// ── Copy-bet: last-known marketId per sky-exchange hostname ───────────────────
// bxawscf.sky-exchange.com needs ?marketId=X to render the fancy-bet table.
// We capture it whenever the user visits the page so we can reuse it on navigation.
const siteMarketIds = new Map<string, string>(); // hostname → marketId

// ── Copy-bet: schedule click+fill+bet injection into a tab ───────────────────

function scheduleCopyBetInjection(
  tabId: number,
  marketName: string,
  side: "BACK" | "LAY",
  oddsValue: string,
  stake: number,
  profile: ReturnType<typeof profileForType>,
  delayMs: number,
  label: string,
) {
  // Mark tab as in-flight so its injected click doesn't loop back
  copyBetInFlight.add(tabId);
  setTimeout(() => copyBetInFlight.delete(tabId), 10000);

  setTimeout(async () => {
    // Step 1: find viewport coords of the target odds cell
    const coordsResult = await chrome.scripting
      .executeScript({
        target: { tabId },
        world: "MAIN",
        func: findMarketOddsTarget,
        args: [marketName, side, oddsValue],
      })
      .catch(() => null);

    type CandLog = {
      name: string;
      side: string;
      odds: string;
      nameSim: number;
      sideSim: number;
      oddsSim: number;
      total: number;
    };
    type FindResult =
      | {
          ok: true;
          x: number;
          y: number;
          matchedName: string;
          matchedSide: string;
          matchedOdds: string;
          matchedScore: number;
          candidates: CandLog[];
        }
      | {
          ok: false;
          bestName: string;
          bestScore: number;
          candidates: CandLog[];
          rawCount: number;
          namedCount: number;
          noNameSample: Array<{ cls: string; odds: string; html: string }>;
          noIsBetSample: Array<{ cls: string; odds: string }>;
        };
    const findResult = coordsResult?.[0]?.result as FindResult | null;

    if (!findResult || !findResult.ok) {
      const raw = findResult?.rawCount ?? "?";
      const named = findResult?.namedCount ?? "?";
      broadcastLog(
        `NO MATCH | "${marketName}" | btns=${raw} named=${named} | best="${findResult?.bestName ?? "NONE"}" ${findResult?.bestScore ?? 0}%`,
        "error",
      );
      const topCands =
        findResult?.candidates
          .slice(0, 4)
          .map((c) => `"${c.name}" ${c.side} ${c.odds} →${c.total}%`)
          .join(" | ") ?? "";
      if (topCands) broadcastLog(`Candidates: ${topCands}`, "info");
      const noName = findResult?.noNameSample ?? [];
      if (noName.length)
        broadcastLog(
          `No-name btns (${noName.length}): ${noName.map((n) => `cls="${n.cls}" odds=${n.odds}`).join(" | ")}`,
          "info",
        );
      const noIsBet = findResult?.noIsBetSample ?? [];
      if (noIsBet.length)
        broadcastLog(
          `Rejected by isBetBtn (${noIsBet.length}): ${noIsBet.map((n) => `cls="${n.cls}" odds=${n.odds}`).join(" | ")}`,
          "info",
        );
      return;
    }

    // ── MATCH found ──────────────────────────────────────────────────────────
    broadcastLog(
      `MATCH | "${findResult.matchedName}" ${findResult.matchedSide} odds=${findResult.matchedOdds} score=${findResult.matchedScore}%`,
      "ok",
    );
    const topCands = findResult.candidates
      .slice(0, 4)
      .map(
        (c) =>
          `"${c.name}" ${c.side} ${c.odds} nm=${c.nameSim}% sd=${c.sideSim}% od=${c.oddsSim}% →${c.total}%`,
      )
      .join(" | ");
    if (topCands) broadcastLog(`Candidates: ${topCands}`, "info");

    const coords = findResult;

    // Log exactly which element the extension is about to click — compare with [SRC] log
    const targetInfo = await chrome.scripting
      .executeScript({
        target: { tabId },
        world: "MAIN",
        func: () => {
          const el = document.querySelector(
            "[data-cext]",
          ) as HTMLElement | null;
          if (!el) return "NO_MARKED_ELEMENT";
          function xpath(node: Element | null): string {
            const parts: string[] = [];
            while (node && node !== document.documentElement) {
              let i = 1;
              let s = node.previousElementSibling;
              while (s) {
                if (s.tagName === node.tagName) i++;
                s = s.previousElementSibling;
              }
              parts.unshift(`${node.tagName.toLowerCase()}[${i}]`);
              node = node.parentElement;
            }
            return "/" + parts.join("/");
          }
          return `tag=${el.tagName} cls="${el.className}" html=${el.outerHTML.slice(0, 200)} xpath=${xpath(el)}`;
        },
      })
      .catch(() => null);
    broadcastLog(
      `[TGT] ${(targetInfo as any)?.[0]?.result ?? "script failed"}`,
      "info",
    );

    // ── DOM debug: capture pre-click element + start MutationObserver ──────────
    const preClickInfo = await chrome.scripting
      .executeScript({
        target: { tabId },
        world: "MAIN",
        func: (x: number, y: number) => {
          const el = document.elementFromPoint(x, y) as HTMLElement | null;
          function xpath(node: Element | null): string {
            const parts: string[] = [];
            while (node && node !== document.documentElement) {
              let i = 1;
              let s = node.previousElementSibling;
              while (s) {
                if (s.tagName === node.tagName) i++;
                s = s.previousElementSibling;
              }
              parts.unshift(`${node.tagName.toLowerCase()}[${i}]`);
              node = node.parentElement;
            }
            return "/" + parts.join("/");
          }
          const mutations: string[] = [];
          const obs = new MutationObserver((list) => {
            for (const m of list) {
              const t = m.target as Element;
              if (m.type === "attributes") {
                mutations.push(
                  `ATTR ${t.tagName}#${t.id}.${(t.className + "").split(" ")[0]} @${m.attributeName}: "${m.oldValue}"→"${t.getAttribute(m.attributeName!)}"`,
                );
              } else if (m.type === "childList") {
                if (m.addedNodes.length)
                  mutations.push(
                    `ADD(${m.addedNodes.length}) in ${t.tagName}.${(t.className + "").slice(0, 30)}: ${(m.addedNodes[0] as Element).outerHTML?.slice(0, 80) ?? ""}`,
                  );
                if (m.removedNodes.length)
                  mutations.push(
                    `REM(${m.removedNodes.length}) from ${t.tagName}.${(t.className + "").slice(0, 30)}`,
                  );
              }
            }
          });
          obs.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeOldValue: true,
          });
          (window as any).__dbgObs = obs;
          (window as any).__dbgMuts = mutations;
          if (!el) return "NO_ELEMENT_AT_COORDS";
          return `${el.tagName} cls="${el.className}" id="${el.id}" txt="${el.innerText?.slice(0, 40)}" rect=${JSON.stringify(el.getBoundingClientRect().toJSON())} xpath=${xpath(el)} html=${el.outerHTML.slice(0, 200)}`;
        },
        args: [coords.x, coords.y],
      })
      .catch(() => null);
    broadcastLog(
      `[DBG-PRE] ${(preClickInfo as any)?.[0]?.result ?? "script failed"}`,
      "info",
    );

    // Re-scroll [data-cext] into view and capture fresh coordinates right before
    // the CDP click — Angular may have re-rendered and reset scroll position
    // since findMarketOddsTarget ran, making the stored coords stale.
    const liveResult = await chrome.scripting
      .executeScript({
        target: { tabId },
        world: "MAIN",
        func: () => {
          const el = document.querySelector(
            "[data-cext]",
          ) as HTMLElement | null;
          if (!el) return null;
          el.scrollIntoView({
            block: "nearest",
            behavior: "instant" as ScrollBehavior,
          });
          const r = el.getBoundingClientRect();
          return {
            x: Math.round(r.left + r.width / 2),
            y: Math.round(r.top + r.height / 2),
          };
        },
      })
      .catch(() => null);
    const live = (liveResult as any)?.[0]?.result as {
      x: number;
      y: number;
    } | null;
    const clickX = live?.x ?? coords.x;
    const clickY = live?.y ?? coords.y;

    // Step 2: trusted CDP click so Angular/anti-bot guards see isTrusted=true
    broadcastLog(`CLICK SENT x=${clickX} y=${clickY} → ${label}`, "info");
    try {
      await chrome.debugger.attach({ tabId }, "1.3");
      await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: clickX,
        y: clickY,
        button: "none",
        clickCount: 0,
        modifiers: 0,
      } as object);
      await new Promise((r) => setTimeout(r, 80));
      await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
        type: "mousePressed",
        x: clickX,
        y: clickY,
        button: "left",
        clickCount: 1,
        modifiers: 0,
      } as object);
      await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
        type: "mouseReleased",
        x: clickX,
        y: clickY,
        button: "left",
        clickCount: 1,
        modifiers: 0,
      } as object);
      await chrome.debugger.detach({ tabId });
    } catch {
      // Fallback when debugger is already attached (DevTools open)
      await chrome.scripting
        .executeScript({
          target: { tabId },
          world: "MAIN",
          func: (x: number, y: number) => {
            const el = document.elementFromPoint(x, y) as HTMLElement | null;
            if (el) el.click();
          },
          args: [clickX, clickY],
        })
        .catch(() => {});
    }

    // Direct element click via Angular zone: handles sites where an overlay div
    // sits on top of the odds cell and intercepts the CDP coordinate click.
    // The [data-cext] marker was set on the actual odds element by findMarketOddsTarget.
    await chrome.scripting
      .executeScript({
        target: { tabId },
        world: "MAIN",
        func: () => {
          const el = document.querySelector(
            "[data-cext]",
          ) as HTMLElement | null;
          if (!el) return;
          el.removeAttribute("data-cext");
          const w = window as any;
          const tas = w.getAllAngularTestabilities?.();
          if (tas?.length && tas[0]._ngZone?.run) {
            tas[0]._ngZone.run(() => el.click());
          } else if (w.jQuery) {
            w.jQuery(el).trigger("click");
          } else {
            el.click();
          }
        },
      })
      .catch(() => {});

    broadcastLog(`Copy-bet: market clicked on ${label}`, "info");

    // ── DOM debug: collect mutations + post-click element state ────────────────
    setTimeout(async () => {
      const postClickInfo = await chrome.scripting
        .executeScript({
          target: { tabId },
          world: "MAIN",
          func: (x: number, y: number, betSlipSels: string[]) => {
            const obs = (window as any).__dbgObs;
            if (obs) obs.disconnect();
            const muts: string[] = (window as any).__dbgMuts ?? [];
            const el = document.elementFromPoint(x, y) as HTMLElement | null;
            const postEl = el
              ? `${el.tagName} cls="${el.className}" aria-selected="${el.getAttribute("aria-selected")}" aria-expanded="${el.getAttribute("aria-expanded")}"`
              : "null";
            // Check if any bet slip container is now visible
            function isVisible(e: Element) {
              const r = e.getBoundingClientRect();
              const s = window.getComputedStyle(e);
              return (
                r.width > 0 &&
                r.height > 0 &&
                s.display !== "none" &&
                s.visibility !== "hidden"
              );
            }
            const openSlip = betSlipSels
              .map((s) => {
                try {
                  const e = document.querySelector(s);
                  return e && isVisible(e) ? `VISIBLE:${s}` : null;
                } catch {
                  return null;
                }
              })
              .filter(Boolean);
            return { muts: muts.slice(0, 20), postEl, openSlip };
          },
          args: [coords.x, coords.y, profile.amountSelectors],
        })
        .catch(() => null);

      const dbg = (postClickInfo as any)?.[0]?.result as {
        muts: string[];
        postEl: string;
        openSlip: string[];
      } | null;
      if (dbg) {
        broadcastLog(`[DBG-POST] el: ${dbg.postEl}`, "info");
        broadcastLog(
          `[DBG-SLIP] visible inputs: ${dbg.openSlip.length ? dbg.openSlip.join(", ") : "NONE — bet slip did NOT open"}`,
          dbg.openSlip.length ? "ok" : "error",
        );
        if (dbg.muts.length === 0) {
          broadcastLog(
            "[DBG-MUT] 0 DOM mutations — click had NO effect on DOM",
            "error",
          );
        } else {
          dbg.muts.forEach((m, i) =>
            broadcastLog(`[DBG-MUT-${i + 1}] ${m}`, "info"),
          );
        }
      }
    }, 600);

    // Step 3: fill stake after betslip appears — ready for admin signal to place bet
    setTimeout(async () => {
      await chrome.scripting
        .executeScript({
          target: { tabId },
          world: "MAIN",
          func: runFillOnce,
          args: [stake, profile.amountSelectors, profile.displaySelectors],
        })
        .catch(() => {});
      broadcastLog(
        `Copy-bet: ready on ${label} — waiting for admin signal`,
        "ok",
      );
    }, 1500);
  }, delayMs);
}

// ── Copy-bet: auto-navigation helpers ────────────────────────────────────────

function extractEventId(path: string): string | null {
  const m = path.match(/(?:fullmarkets\/|eventId=)(\d+)/i);
  return m ? m[1] : null;
}

// ── Copy-bet: open copy sites, auto-navigate if needed, then mirror the bet ──

async function handleCopyBet(
  senderTabUrl: string,
  marketName: string,
  side: "BACK" | "LAY",
  oddsValue: string,
  path: string,
) {
  const { siteConfigs, userSettings } = (await chrome.storage.local.get([
    "siteConfigs",
    "userSettings",
  ])) as {
    siteConfigs?: SiteConfig[];
    userSettings?: UserSettings;
  };
  if (!siteConfigs?.length) return;

  const senderConfig = siteConfigs.find((s) => {
    try {
      return senderTabUrl.includes(new URL(s.url).hostname);
    } catch {
      return false;
    }
  });
  if (!senderConfig) {
    broadcastLog("Copy-bet: sender site not in config", "error");
    return;
  }

  // Copy to ALL active+copy-enabled sites regardless of type
  const copySites = siteConfigs.filter(
    (s) => s.copyEnabled && s.active && s.url !== senderConfig.url,
  );
  if (!copySites.length) {
    broadcastLog("Copy-bet: no copy sites enabled", "error");
    return;
  }

  // Event ID is the same across all sky-exchange clones (Betfair event ID)
  const eventId = extractEventId(path);

  const selectorKeys =
    (userSettings as UserSettings | undefined)?.selectorKeys ??
    DEFAULT_SETTINGS.selectorKeys;
  const allTabs = await chrome.tabs.query({});

  for (const copy of copySites) {
    let copyHostname: string;
    try {
      copyHostname = new URL(copy.url).hostname;
    } catch {
      broadcastLog(
        `Copy-bet: invalid URL for site "${copy.url}" — skipping`,
        "error",
      );
      continue;
    }

    const hostname = copyHostname;
    const profile = profileForType(
      resolveUrlType(copy.url, copy.urlType),
      selectorKeys,
    );

    // Match by hostname so http/https differences don't silently drop a tab
    const existingTab = allTabs.find((t) => {
      try {
        return t.url ? new URL(t.url).hostname === copyHostname : false;
      } catch {
        return false;
      }
    });

    const marketUrl = eventId
      ? buildSiteMarketUrl(copy.url, eventId, path, siteMarketIds)
      : null;

    if (existingTab?.id) {
      // Sites with their own event-ID system (sky24x7.co) return null from buildMarketUrl.
      // For those we always inject into whatever page is open and let findMarketOddsTarget find it.
      const alreadyOnEvent =
        !marketUrl ||
        (eventId ? (existingTab.url?.includes(eventId) ?? false) : true);

      if (alreadyOnEvent) {
        broadcastLog(`Copy-bet: mirroring → ${hostname}`, "info");
        scheduleCopyBetInjection(
          existingTab.id,
          marketName,
          side,
          oddsValue,
          copy.stake,
          profile,
          300,
          hostname,
        );
      } else {
        broadcastLog(
          `Copy-bet: navigating ${hostname} to event ${eventId}`,
          "info",
        );
        chrome.tabs.update(existingTab.id, { url: marketUrl! });
        scheduleCopyBetInjection(
          existingTab.id,
          marketName,
          side,
          oddsValue,
          copy.stake,
          profile,
          6000,
          hostname,
        );
      }
    } else if (marketUrl) {
      // No tab open and we know the URL format — open one
      broadcastLog(`Copy-bet: opening new tab for ${hostname}`, "info");
      chrome.tabs
        .create({ url: marketUrl, active: false })
        .then((newTab) => {
          if (newTab.id)
            scheduleCopyBetInjection(
              newTab.id,
              marketName,
              side,
              oddsValue,
              copy.stake,
              profile,
              8000,
              hostname,
            );
        })
        .catch(() => {});
    } else {
      broadcastLog(
        `Copy-bet: no tab for ${hostname} — please open it manually`,
        "error",
      );
    }
  }
}

// ── Tab listeners ─────────────────────────────────────────────────────────────

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.url) {
    startWatcherOnTab(tabId, tab.url);
    // Capture marketId from sky-exchange.com tabs for future navigation
    try {
      const u = new URL(tab.url);
      const mid = u.searchParams.get("marketId");
      if (mid) siteMarketIds.set(u.hostname, mid);
    } catch {}
  }
});

// ── Auth ──────────────────────────────────────────────────────────────────────

async function logout() {
  currentAuth = null;
  disconnectSocket();
  broadcastStatus(false);
  // Keep siteConfigs and userSettings so stakes/toggles survive logout
  await chrome.storage.local.remove(["auth", "logs"]);
}

function broadcastStatus(connected: boolean) {
  chrome.runtime
    .sendMessage({
      type: "STATUS",
      connected,
      username: currentAuth?.username ?? "",
    })
    .catch(() => {});
}

const MAX_STORED_LOGS = 50;

async function broadcastLog(
  text: string,
  kind: "info" | "ok" | "error" = "info",
) {
  const entry = { text, kind, time: new Date().toLocaleTimeString() };
  // Persist to storage so popup can read them even if it was closed
  const { logs } = (await chrome.storage.local.get("logs")) as {
    logs?: (typeof entry)[];
  };
  const updated = [entry, ...(logs ?? [])].slice(0, MAX_STORED_LOGS);
  await chrome.storage.local.set({ logs: updated });
  // Also push to popup if it's open
  chrome.runtime.sendMessage({ type: "LOG", ...entry }).catch(() => {});
}

// ── Keep service worker alive via alarms ──────────────────────────────────────

chrome.alarms.create("keepAlive", { periodInMinutes: 0.4 });
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== "keepAlive") return;
  const { auth } = (await chrome.storage.local.get("auth")) as {
    auth?: AuthState;
  };
  if (auth && !socket?.connected) connectSocket(auth);
});

// ── Message handler (from popup / content) ────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "GET_STATUS") {
    sendResponse({
      connected: socket?.connected ?? false,
      username: currentAuth?.username ?? "",
    });
  }
  if (msg.type === "CONNECT") {
    currentAuth = msg.auth;
    connectSocket(msg.auth);
    sendResponse({ ok: true });
  }
  if (msg.type === "INJECT_WATCHER") {
    chrome.storage.local
      .get(["userSettings", "siteConfigs"])
      .then(({ userSettings, siteConfigs }) => {
        const selectorKeys =
          (userSettings as UserSettings | undefined)?.selectorKeys ??
          DEFAULT_SETTINGS.selectorKeys;
        const siteCfg = (siteConfigs as SiteConfig[] | undefined)?.find(
          (s) => s.url === msg.siteUrl,
        );
        const profile = profileForType(
          siteCfg?.urlType ?? "allPanel",
          selectorKeys,
        );
        chrome.tabs.query({}).then((tabs) => {
          for (const tab of tabs) {
            if (!tab.id || !tab.url) continue;
            try {
              if (tab.url.includes(new URL(msg.siteUrl).hostname)) {
                chrome.scripting
                  .executeScript({
                    target: { tabId: tab.id },
                    world: "MAIN",
                    func: runFillOnce,
                    args: [
                      msg.stake,
                      profile.amountSelectors,
                      profile.displaySelectors,
                    ],
                  })
                  .catch(() => {});
              }
            } catch {}
          }
        });
      });
  }
  if (msg.type === "COPY_BET_DEBUG") {
    const status = msg.gotCtx ? "✓" : "✗";
    broadcastLog(
      `[DBG${status}] text="${msg.text}" market="${msg.marketName}" | ${msg.chain}`,
      "info",
    );
  }
  if (msg.type === "ODDS_CLICKED" && sender.tab?.url) {
    if (sender.tab.id && copyBetInFlight.has(sender.tab.id)) return; // ignore injected clicks
    const clickName = (msg.name ?? "").trim();
    // Filter bet-slip action buttons that leak through as false-positive clicks
    if (
      !clickName ||
      /^(place|submit|confirm|cancel|reset|stake|enter|close)\b/i.test(
        clickName,
      )
    ) {
      broadcastLog(`SKIP slip-btn: "${clickName}"`, "info");
      return;
    }
    broadcastLog(`============================`, "info");
    broadcastLog(
      `SOURCE | ${clickName} | ${msg.side} | odds=${msg.odds ?? "n/a"}`,
      "info",
    );
    handleCopyBet(
      sender.tab.url,
      clickName,
      msg.side,
      msg.odds ?? "",
      msg.path,
    );
  }
  if (msg.type === "TEST_SIGNAL") {
    handleSignal(msg.direction as "up" | "down");
  }
  if (msg.type === "LOGOUT") {
    logout();
  }
  return true;
});

// ── Init on service worker start ──────────────────────────────────────────────

(async () => {
  const { auth } = (await chrome.storage.local.get("auth")) as {
    auth?: AuthState;
  };
  if (auth) {
    currentAuth = auth;
    connectSocket(auth);
  }

  // Re-inject fill watcher into all already-open tabs for active sites.
  // This restores the __cricketExtWatcherInterval lost when the service worker
  // was killed by Chrome (MV3 lifecycle) — otherwise users need a page reload
  // before the stake auto-fills when they open a bet slip.
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id && tab.url && tab.status === "complete") {
      await startWatcherOnTab(tab.id, tab.url).catch(() => {});
    }
  }
})();
