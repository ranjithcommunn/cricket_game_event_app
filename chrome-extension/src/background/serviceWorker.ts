import { io, Socket } from "socket.io-client";
import { AuthState, SiteConfig } from "../shared/types";
import {
  DISPLAY_SELECTORS,
  DISMISS_SELECTORS,
  profileForType,
  DEFAULT_SETTINGS,
  buildSiteMarketUrl,
  ONE_CLICK_CHECKBOX_SELECTORS,
} from "../shared/selectors";
import { UserSettings } from "../shared/types";

const SERVER_URL = "https://unityhub.thecode18.com";
const API_URL = `${SERVER_URL}/api`;

// When a site rejects a bet with BALL_RUNNING, re-open the slip and place it
// again (up to 3 times) as soon as the same odds cell comes back.
//
// Off for now: each round re-fires a real bet and adds seconds, so a single
// signal produced repeated placement attempts across both sites. With this
// false a BALL_RUNNING rejection is reported and left alone. Turning it back
// on restores the retry unchanged.
const BALL_RUNNING_AUTO_RETRY = false;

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
// Last connect_error text, so an infinitely-retrying socket logs each distinct
// reason once instead of every 2–5s.
let lastSocketErrorMsg: string | null = null;

// Tabs where chrome.debugger is already attached — avoids the ~50ms attach
// latency on every bet click. Populated by startWatcherOnTab; cleared on detach.
const debuggerAttached = new Set<number>();

chrome.debugger.onDetach.addListener((source) => {
  if (source.tabId != null) debuggerAttached.delete(source.tabId);
});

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
    lastSocketErrorMsg = null;
    broadcastStatus(true);
    broadcastLog("Socket connected", "ok");
  });

  socket.on("disconnect", () => {
    broadcastStatus(false);
    broadcastLog("Socket disconnected", "error");
  });

  socket.on("signal_received", async (data: { signal: "up" | "down" }) => {
    broadcastLog(`Signal: ${data.signal.toUpperCase()}`, "info");

    // Once a parent site is designated, the whole account is in hover-one-click
    // mode — destinations no longer have a Place Bet button once native 1-click
    // is engaged, so the legacy fill-stake-and-find-button flow can never work
    // and must never run, regardless of ArmedBet state. Missing/expired ArmedBet
    // means the signal is simply skipped, never silently downgraded to legacy.
    if (await isOneClickHoverModeActive()) {
      if (currentArmedBet && !currentArmedBet.executed) {
        await executeArmedBet(data.signal);
      } else if (currentArmedBet) {
        // Normal, expected state: an ArmedBet is one-shot, so every signal after
        // the one that consumed it lands here until the next hover re-arms.
        // Logged at info, not error — this is not a failure.
        broadcastLog(
          `[ADMIN] SKIP — ArmedBet ${currentArmedBet.name} already executed, hover again to re-arm`,
          "info",
        );
      } else {
        broadcastLog("[ADMIN] SKIP — nothing armed, hover a bet first", "info");
      }
      return;
    }

    // Legacy mode only — no parent designated, hover-one-click was never engaged.
    await handleSignal(data.signal);
  });

  socket.on("connect_error", async (err) => {
    const isAuthErr = /auth|token|jwt|unauthorized/i.test(err.message);

    // Reconnection is infinite with a 2–5s delay, so log only when the reason
    // changes. Without this the panel floods; without logging at all (the
    // previous behaviour) a non-auth failure produced no output whatsoever,
    // leaving "socket not connecting" with nothing to go on.
    if (err.message !== lastSocketErrorMsg) {
      lastSocketErrorMsg = err.message;
      broadcastLog(
        `Socket connect failed: ${err.message}${isAuthErr ? " — refreshing token" : ""}`,
        "error",
      );
    }

    if (!isAuthErr || !auth.refreshToken) return;
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: auth.refreshToken }),
      });
      if (!res.ok) {
        broadcastLog(
          `Token refresh rejected (HTTP ${res.status}) — log out and back in`,
          "error",
        );
        return;
      }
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

  // Build the list of tabs to process first (dedup by hostname)
  const processedHosts = new Set<string>();
  type TabWork = {
    tab: chrome.tabs.Tab;
    matchingSite: (typeof activeSites)[0];
    profile: ReturnType<typeof profileForType>;
    hostname: string;
  };
  const work: TabWork[] = [];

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
    if (processedHosts.has(hostname)) continue;
    processedHosts.add(hostname);

    const profile = profileForType(
      resolveUrlType(matchingSite.url, matchingSite.urlType),
      selectorKeys,
    );
    work.push({ tab, matchingSite, profile, hostname });
  }

  // Phase A: fill stakes on all sites concurrently.
  // Also inject a fetch/XHR interceptor into each tab so checkBetOutcome can
  // read the raw server response instead of relying on toast DOM selectors —
  // much more reliable across different site UI frameworks.
  await Promise.all(
    work.map(async ({ tab, matchingSite, profile, hostname }) => {
      broadcastLog(`Filling ${hostname} stake=${matchingSite.stake}`, "info");

      // Inject once per page-load (guarded by __cextFetchWrapped flag).
      await chrome.scripting
        .executeScript({
          target: { tabId: tab.id! },
          world: "MAIN",
          func: () => {
            const w = window as any;
            if (w.__cextFetchWrapped) return;
            w.__cextFetchWrapped = true;
            w.__cextBRResult = null;
            // Wrap fetch
            const _f = window.fetch;
            window.fetch = async function (...a: Parameters<typeof fetch>) {
              const r = await _f.apply(this, a);
              r.clone().text().then(t => {
                if (/ball.?running/i.test(t)) w.__cextBRResult = 'ball_running';
              }).catch(() => {});
              return r;
            };
            // Wrap XHR (some sites use XMLHttpRequest instead of fetch)
            const _send = XMLHttpRequest.prototype.send;
            XMLHttpRequest.prototype.send = function (...a) {
              this.addEventListener('load', () => {
                if (/ball.?running/i.test(this.responseText || '')) w.__cextBRResult = 'ball_running';
              });
              return _send.apply(this, a);
            };
            // WebSocket: patch EventTarget.dispatchEvent so existing WS connections
            // are covered too (MUI exchange sites deliver bet results over WS).
            const _dispatch = EventTarget.prototype.dispatchEvent;
            EventTarget.prototype.dispatchEvent = function (ev: Event) {
              if (ev.type === 'message' && this instanceof WebSocket) {
                try {
                  const d = (ev as MessageEvent).data;
                  if (typeof d === 'string' && /ball.?running/i.test(d)) w.__cextBRResult = 'ball_running';
                } catch {}
              }
              return _dispatch.call(this, ev);
            };
          },
        })
        .catch(() => {});

      await chrome.scripting
        .executeScript({
          target: { tabId: tab.id! },
          world: "MAIN",
          func: runFillOnce,
          args: [matchingSite.stake, profile.amountSelectors, profile.displaySelectors],
        })
        .catch((e) => {
          broadcastLog(`Fill error on ${hostname}: ${e?.message ?? e}`, "error");
        });

      // Confirm what value actually landed in the stake input after fill.
      const fillCheck = await chrome.scripting
        .executeScript({
          target: { tabId: tab.id! },
          world: "MAIN",
          func: (sels: string[]) => {
            for (const sel of sels) {
              const el = document.querySelector(sel) as HTMLInputElement | null;
              if (el && (el.value || el.textContent)) {
                return `[${sel}] = "${el.value || el.textContent?.trim()}"`;
              }
            }
            return 'no stake input found';
          },
          args: [profile.amountSelectors],
        })
        .catch(() => null);
      const fillStatus = (fillCheck as any)?.[0]?.result ?? 'check failed';
      broadcastLog(`Stake filled on ${hostname}: ${fillStatus}`, "info");
    })
  );

  // Phase B: find Place Bet button position on every site in parallel.
  // All sites poll concurrently; we wait for the SLOWEST one (or timeout).
  // This is what enables Phase C to fire all clicks at the same instant.
  type ReadySite = {
    tabId: number;
    hostname: string;
    pos: { x: number; y: number };
    profile: ReturnType<typeof profileForType>;
    stake: number;
    btnSels: string[];
    confirmSels: string[];
  };

  // Ceiling when no site is ready yet — a slip may still be rendering.
  const findDeadline = Date.now() + 5000;
  // Once ANY site is ready, how long the rest get before we fire without them.
  // Phase C below deliberately clicks every ready site at the same instant, so
  // some waiting is wanted — but a site whose slip never opened would otherwise
  // hold the ready ones for the entire 5s, which is what made a bet land 5s
  // after its signal. These are mirrors of one platform: if one has rendered
  // its button, the others are milliseconds behind, and anything still missing
  // after the grace window was never going to appear.
  const stragglerGraceMs = 800;
  let firstReadyAt: number | null = null;

  const readySites = (
    await Promise.all(
      work.map(async ({ tab, matchingSite, profile, hostname }): Promise<ReadySite | null> => {
        const tabId = tab.id!;
        const btnSels =
          direction === "up" ? profile.upButtonSelectors : profile.downButtonSelectors;

        while (
          Date.now() < findDeadline &&
          (firstReadyAt === null || Date.now() < firstReadyAt + stragglerGraceMs)
        ) {
          const pos = await findPlaceBetPosition(
            tabId, btnSels, profile.amountSelectors, matchingSite.stake,
          );
          if (pos) {
            if (firstReadyAt === null) firstReadyAt = Date.now();
            return {
              tabId, hostname, pos, profile,
              stake: matchingSite.stake, btnSels,
              confirmSels: profile.confirmSelectors,
            };
          }
          await new Promise(r => setTimeout(r, 100));
        }
        broadcastLog(
          `Place Bet: button not found on ${hostname}` +
            (firstReadyAt === null ? "" : " — fired without it") +
            (lastPlaceBetDiag ? ` | ${lastPlaceBetDiag}` : ""),
          "error",
        );
        return null;
      })
    )
  ).filter((s): s is ReadySite => s !== null);

  if (!readySites.length) return;

  // Phase C-pre: attach debugger to every site that isn't pre-attached yet.
  // chrome.debugger.attach is slow and Chrome serialises it across tabs —
  // if we let fireCdpClick do the attach inside the simultaneous Promise.all,
  // the second tab blocks until the first finishes attaching, staggering clicks
  // by 100–4000ms per site. Attaching everything here, before the fire loop,
  // means Phase C only sends already-open CDP commands in parallel.
  await Promise.all(
    readySites
      .filter((s) => !debuggerAttached.has(s.tabId))
      .map(async (s) => {
        try {
          await chrome.debugger.attach({ tabId: s.tabId }, "1.3");
          debuggerAttached.add(s.tabId);
        } catch {
          // Already attached or DevTools open — fireCdpClick handles fallback
        }
      }),
  );

  // Phase C: fire CDP clicks to ALL ready sites simultaneously.
  // Every site in readySites clicks at the exact same moment.
  await Promise.all(
    readySites.map(async (site) => {
      const { tabId, hostname, profile, stake, btnSels, confirmSels } = site;
      let currentPos = site.pos;
      let ballRunningRetries = 0;

      copyBetInFlight.add(tabId);
      setTimeout(() => copyBetInFlight.delete(tabId), 15000);

      const doConfirm = () => {
        if (!confirmSels.length) return;
        setTimeout(() => {
          chrome.scripting
            .executeScript({
              target: { tabId },
              world: "MAIN",
              func: (sels: string[]) => {
                for (const sel of sels) {
                  const el = document.querySelector(sel);
                  if (el) { (el as HTMLElement).click(); return; }
                }
              },
              args: [confirmSels],
            })
            .catch(() => {});
        }, 600);
      };

      const placeBetNow = async (): Promise<void> => {
        // Reset interceptor flag so this bet's response is checked fresh.
        await chrome.scripting.executeScript({
          target: { tabId }, world: 'MAIN',
          func: () => { (window as any).__cextBRResult = null; },
        }).catch(() => {});
        await fireCdpClick(tabId, currentPos, btnSels);
        broadcastLog(`Placing bet on ${hostname} (${direction})`, "ok");
        doConfirm();

        // Background BALL_RUNNING monitor — zero latency on successful bets.
        checkBetOutcome(tabId).then(async (outcome) => {
          if (outcome !== "ball_running") return;
          if (!BALL_RUNNING_AUTO_RETRY) {
            broadcastLog(
              `BALL_RUNNING on ${hostname} — bet rejected (auto-retry off)`,
              "error",
            );
            return;
          }
          if (ballRunningRetries >= 3) {
            broadcastLog(`BALL_RUNNING on ${hostname} — max retries reached`, "error");
            return;
          }
          ballRunningRetries++;
          broadcastLog(
            `BALL_RUNNING on ${hostname} — auto-retry ${ballRunningRetries}/3`,
            "error",
          );

          // Start watching immediately — restageForBallRunning polls every 50ms
          // until the exact same odds cell is enabled again, then fires.
          await restageForBallRunning(tabId);

          // Re-find button after re-stage (slip just reopened)
          const retryDeadline = Date.now() + 5000;
          let newPos: { x: number; y: number } | null = null;
          while (Date.now() < retryDeadline) {
            newPos = await findPlaceBetPosition(tabId, btnSels, profile.amountSelectors, stake);
            if (newPos) break;
            await new Promise(r => setTimeout(r, 50));
          }

          if (newPos) {
            currentPos = newPos;
            await placeBetNow();
          } else {
            broadcastLog(`BALL_RUNNING retry: button not found on ${hostname}`, "error");
          }
        });
      };

      await placeBetNow();
    })
  );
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

// Find the Place Bet button and return its screen coordinates.
// Fills stake, force-enables button, and checks visibility in one IPC call.
// Returns null if button not visible yet — caller should retry.
// Why the most recent findPlaceBetPosition found nothing. Module-level so the
// three existing call sites keep their { x, y } | null contract.
let lastPlaceBetDiag = "";

async function findPlaceBetPosition(
  tabId: number,
  buttonSelectors: string[],
  amountSelectors: string[],
  stake: number,
): Promise<{ x: number; y: number } | null> {
  await chrome.scripting
    .executeScript({
      target: { tabId },
      world: "MAIN",
      func: runDismissWatcher,
      args: [DISMISS_SELECTORS],
    })
    .catch(() => {});

  const posResult = await chrome.scripting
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
            else (stakeEl as HTMLInputElement).value = String(stakeVal);
            stakeEl.dispatchEvent(new Event("input", { bubbles: true }));
            stakeEl.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }
        // Why nothing matched, for when it doesn't. Kept short: this is
        // broadcast to the log panel.
        const diag: string[] = [];

        for (const sel of btnSels) {
          // "text:Exact Label" is a last-resort fallback for buttons with no
          // usable class/id (e.g. plain Tailwind utility classes) — matched by
          // exact visible text instead of a CSS selector. Only ever reached
          // when no earlier CSS selector found a visible match.
          const ms = sel.startsWith("text:")
            ? Array.from(document.querySelectorAll("button")).filter(
                (b) => (b.textContent ?? "").trim() === sel.slice(5),
              )
            : Array.from(document.querySelectorAll(sel));
          if (!ms.length) continue;

          let hidden = 0;
          let covered = 0;
          for (let i = 0; i < ms.length; i++) {
            if (!isVisible(ms[i])) {
              hidden++;
              continue;
            }
            const btn = ms[i] as HTMLButtonElement;
            btn.disabled = false;
            btn.classList.remove("disabled", "disable");
            const r = btn.getBoundingClientRect();
            const x = Math.round(r.left + r.width / 2);
            const y = Math.round(r.top + r.height / 2);
            const top = document.elementFromPoint(x, y);
            if (top && !btn.contains(top) && top !== btn) {
              // Something is sitting on top of this button. Previously this
              // returned null and abandoned the whole search, so a single
              // obscured candidate — a toast, the marquee banner, any overlay
              // — made every remaining match and selector unreachable and the
              // button was reported missing. Skip this one and keep looking.
              covered++;
              if (covered <= 2) {
                diag.push(
                  `${sel}[${i}] covered by ${top.tagName}.${String(top.className || "").slice(0, 25)}`,
                );
              }
              continue;
            }
            return { pos: { x, y }, diag: "" };
          }
          diag.push(`${sel}: ${ms.length} match, ${hidden} hidden, ${covered} covered`);
        }
        return {
          pos: null,
          diag: diag.length ? diag.slice(0, 4).join(" | ") : "no selector matched anything",
        };
      },
      args: [buttonSelectors, amountSelectors, stake],
    })
    .catch(() => null);

  const out = (posResult as any)?.[0]?.result ?? null;
  lastPlaceBetDiag = out?.diag ?? "no result from page";
  return out?.pos ?? null;
}

// Fire a trusted CDP mouse click at the given screen coordinates.
// Falls back to synthetic .click() if debugger attach fails (DevTools open).
async function fireCdpClick(
  tabId: number,
  pos: { x: number; y: number },
  buttonSelectors: string[] = [],
): Promise<void> {
  try {
    if (!debuggerAttached.has(tabId)) {
      await chrome.debugger.attach({ tabId }, "1.3");
    }
    await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
      type: "mouseMoved", x: pos.x, y: pos.y, button: "none", clickCount: 0, modifiers: 0,
    } as object);
    await new Promise((r) => setTimeout(r, 10));
    await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
      type: "mousePressed", x: pos.x, y: pos.y, button: "left", clickCount: 1, modifiers: 0,
    } as object);
    await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
      type: "mouseReleased", x: pos.x, y: pos.y, button: "left", clickCount: 1, modifiers: 0,
    } as object);
    await chrome.debugger.detach({ tabId });
    debuggerAttached.delete(tabId);
    chrome.debugger.attach({ tabId }, "1.3").then(() => {
      debuggerAttached.add(tabId);
    }).catch(() => {});
  } catch {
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
}

// Backward-compat wrapper: find position then click (used by restageForBallRunning).
async function trustedClickOnTab(
  tabId: number,
  buttonSelectors: string[],
  amountSelectors: string[],
  stake: number,
): Promise<boolean> {
  const pos = await findPlaceBetPosition(tabId, buttonSelectors, amountSelectors, stake);
  if (!pos) return false;
  await fireCdpClick(tabId, pos, buttonSelectors);
  return true;
}

// Polls the tab DOM for up to ~3s after a Place Bet click, looking for a
// BALL_RUNNING rejection toast. Runs async/in-background so it adds zero
// latency to successful bets. Returns 'ball_running' if detected, 'other' if
// no rejection found within the window.
async function checkBetOutcome(tabId: number): Promise<'ball_running' | 'other'> {
  await new Promise(r => setTimeout(r, 100)); // wait for server round-trip
  for (let i = 0; i < 30; i++) {
    const res = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: () => {
        const re = /ball.?running/i;

        // ── Fetch/XHR/WebSocket interceptor result ───────────────────────────
        if ((window as any).__cextBRResult === 'ball_running') return 'ball_running';

        // ── Specific error-phrase body scan ──────────────────────────────────
        // Market table banners say only "BALL RUNNING" (two words).
        // Error toasts say "Market status is BALL_RUNNING" or "Bet failed".
        // This regex matches the toast text only, so body scan is safe here.
        const bodyText = document.body.textContent ?? '';
        if (/(?:bet\s+failed|market\s+status).*ball.?running/i.test(bodyText) ||
            /ball.?running.*(?:bet\s+failed|market\s+status)/i.test(bodyText)) {
          return 'ball_running';
        }

        // ── Ionic components: message lives in shadow DOM, not textContent ──────
        // Check .message property first (set by Ionic before rendering), then
        // pierce shadowRoot for the rendered text.
        const ionTags = ['ion-toast', 'ion-alert'];
        for (const tag of ionTags) {
          const els = document.querySelectorAll(tag);
          for (let j = 0; j < els.length; j++) {
            const el = els[j] as any;
            if (re.test(el.message ?? '')) return 'ball_running';
            const shadow = el.shadowRoot;
            if (shadow) {
              const msgEl = shadow.querySelector(
                '.toast-message,.toast-content-message,.alert-message,.alert-sub-title',
              ) as HTMLElement | null;
              if (msgEl && re.test(msgEl.textContent ?? '')) return 'ball_running';
            }
          }
        }

        // ── Non-Ionic / MUI / generic toasts (textContent works fine here) ────
        const sels = [
          '.toast-message', '.alert-message',
          'ion-toast-wrapper', '.toast-wrapper',
          '[role="alert"]',
          '.MuiAlert-root', '.MuiSnackbar-root', '.MuiAlert-message',
          '[class*="toast"]', '[class*="snackbar"]', '[class*="notification"]',
          '[class*="error-msg"]',
        ];
        for (const s of sels) {
          const els = document.querySelectorAll(s);
          for (let j = 0; j < els.length; j++) {
            if (re.test(els[j].textContent ?? '')) return 'ball_running';
          }
        }

        // NOTE: do NOT scan document.body.textContent — market tables contain
        // "BALL RUNNING" banners for OTHER markets even when our bet succeeded,
        // which causes false positives and duplicate bets.
        return null;
      },
    }).catch(() => null);
    if ((res as any)?.[0]?.result === 'ball_running') return 'ball_running';
    await new Promise(r => setTimeout(r, 150));
  }
  return 'other';
}

// After BALL_RUNNING, the site closes the bet slip. This re-opens it by
// re-running findMarketOddsTarget on the target tab, CDP-clicking the odds
// cell, and filling the stake — exactly as scheduleCopyBetInjection does.
// Returns after the stake fill delay so the caller can immediately tryPlace.
async function restageForBallRunning(tabId: number): Promise<boolean> {
  const p = lastCopyBetStage.get(tabId);
  if (!p) return false;

  type FindOk = {
    ok: true;
    x: number;
    y: number;
    matchedOdds: string;
    matchedSide: string;
  };

  // Single polling loop: keep scanning the market every 300ms for up to 30s
  // until the EXACT target odds cell reappears AND is no longer disabled.
  // This handles both "market still suspended" and "odds briefly changed"
  // scenarios — we simply wait for our price to come back, then fire.
  broadcastLog(
    `Re-stage: watching for ${p.side} ${p.oddsValue} on ${p.label}…`,
    "info",
  );

  let readyCoords: { x: number; y: number } | null = null;
  const watchDeadline = Date.now() + 30000; // 30s window — covers full delivery + market reopen

  while (Date.now() < watchDeadline) {
    const result = await chrome.scripting
      .executeScript({
        target: { tabId },
        world: "MAIN",
        func: findMarketOddsTarget,
        args: [p.marketName, p.side, p.oddsValue],
      })
      .catch(() => null);

    const found = result?.[0]?.result as FindOk | { ok: false } | null;

    if (found?.ok) {
      const r = found as FindOk;
      // Exact same odds + side?
      if (
        parseFloat(r.matchedOdds) === parseFloat(p.oddsValue) &&
        r.matchedSide === p.side
      ) {
        // Is the cell enabled (not disabled by BALL_RUNNING)?
        const statusRes = await chrome.scripting
          .executeScript({
            target: { tabId },
            world: "MAIN",
            func: () => {
              const el = document.querySelector(
                "[data-cext]",
              ) as HTMLElement | null;
              if (!el) return "lost";
              return el.classList.contains("disabled") ? "disabled" : "ready";
            },
          })
          .catch(() => null);
        const status = (statusRes as any)?.[0]?.result as string | null;
        if (status === "ready") {
          readyCoords = { x: r.x, y: r.y };
          break;
        }
      }
    }

    await new Promise((r) => setTimeout(r, 50));
  }

  if (!readyCoords) {
    broadcastLog(
      `Re-stage: ${p.side} ${p.oddsValue} not available within 30s on ${p.label} — giving up`,
      "error",
    );
    return false;
  }

  broadcastLog(
    `Re-stage: ${p.side} ${p.oddsValue} back on ${p.label} — opening slip`,
    "ok",
  );

  const { x, y } = readyCoords;

  // Guard: prevent the re-stage click from triggering copy-bet SOURCE cascade
  copyBetInFlight.add(tabId);
  setTimeout(() => copyBetInFlight.delete(tabId), 3000);

  // CDP click to reopen the slip
  try {
    if (!debuggerAttached.has(tabId))
      await chrome.debugger.attach({ tabId }, "1.3");
    await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x,
      y,
      button: "none",
      clickCount: 0,
      modifiers: 0,
    } as object);
    await new Promise((r) => setTimeout(r, 10));
    await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
      type: "mousePressed",
      x,
      y,
      button: "left",
      clickCount: 1,
      modifiers: 0,
    } as object);
    await chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x,
      y,
      button: "left",
      clickCount: 1,
      modifiers: 0,
    } as object);
    await chrome.debugger.detach({ tabId });
    debuggerAttached.delete(tabId);
  } catch {
    await chrome.scripting
      .executeScript({
        target: { tabId },
        world: "MAIN",
        func: (cx: number, cy: number) => {
          const el = document.elementFromPoint(cx, cy) as HTMLElement | null;
          if (el) el.click();
          const cext = document.querySelector(
            "[data-cext]",
          ) as HTMLElement | null;
          if (cext) cext.click();
        },
        args: [x, y],
      })
      .catch(() => {});
  }

  // Angular-zone direct click — catches sites where an overlay blocks coords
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

  // Re-attach debugger for next signal
  chrome.debugger
    .attach({ tabId }, "1.3")
    .then(() => {
      debuggerAttached.add(tabId);
    })
    .catch(() => {});

  // No fixed wait here — the caller's findPlaceBetPosition loop polls every
  // 50ms, fills stake, and fires the moment the Place Bet button appears.
  broadcastLog(`Re-staged ${p.label} — placing bet now`, "ok");
  return true;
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

  // Pre-attach debugger now so trustedClickOnTab skips the ~50ms attach at signal time.
  // Fire-and-forget — if DevTools is already open on this tab, attach will fail
  // silently and trustedClickOnTab will attach on demand instead.
  chrome.debugger.attach({ tabId }, "1.3").then(() => {
    debuggerAttached.add(tabId);
  }).catch(() => {});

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

// dryRun / requireExactMatch are additive params for the hover-one-click prototype's
// PREP and EXEC phases — default to false so the existing copy-bet call path (which
// omits them) behaves exactly as before, byte-for-byte.
function findMarketOddsTarget(
  srcName: string,
  srcSide: "BACK" | "LAY",
  srcOdds: string,
  dryRun: boolean = false,
  requireExactMatch: boolean = false,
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
    }
  | {
      // requireExactMatch result shape — used only by the hover-one-click prototype's
      // PREP (dryRun=true) and EXEC (dryRun=false) phases.
      status: "READY" | "NOT_FOUND" | "SIDE_MISMATCH" | "ODDS_MISMATCH";
      matchedName?: string;
      matchedSide?: string;
      matchedOdds?: string;
      x?: number;
      y?: number;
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
    // Exact price when the site publishes it, rather than inferring from text.
    const priced = (el.getAttribute("data-price") || "").trim();
    if (/^\d{1,6}(\.\d+)?$/.test(priced)) return priced;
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

  // Some sites state the side outright on the odds button instead of encoding
  // it in a class — data-odd-type="back|lay" alongside data-price. The
  // playbro.live mirrors do, and their theme classes (bg-bg_color_layBtnBg)
  // defeat the class test below entirely, because "lay" sits inside one
  // underscore-joined word so \blay\b never matches. Checked first since it is
  // exact; returns null for every site that does not publish it.
  function sideFromDataAttr(el: Element): "BACK" | "LAY" | null {
    const t = (el.getAttribute("data-odd-type") || "").trim().toLowerCase();
    if (t === "back") return "BACK";
    if (t === "lay") return "LAY";
    return null;
  }

  function isBetBtn(el: Element): boolean {
    const cls = (el.getAttribute("class") || "").toLowerCase();
    if (/\bheader\b/.test(cls)) return false;
    if (sideFromDataAttr(el) && el.hasAttribute("data-price")) return true;
    // Match standalone back/lay/yes/no AND numbered variants (back1, back2, back3, lay1 etc.)
    // used by Match Odds 3-price columns on many exchange sites.
    const hasBetCls =
      /\b(back|lay|yes|no)\b/.test(cls) || /\b(back|lay)\d+\b/.test(cls);
    return hasBetCls && !!getOdds(el);
  }

  function getSide(el: Element): "BACK" | "LAY" | null {
    const fromAttr = sideFromDataAttr(el);
    if (fromAttr) return fromAttr;
    const cls = (el.getAttribute("class") || "").toLowerCase();
    if (/\b(back|yes)\b/.test(cls) || /\bback\d+\b/.test(cls)) return "BACK";
    if (/\b(lay|no)\b/.test(cls) || /\blay\d+\b/.test(cls)) return "LAY";
    return null;
  }

  // Walk up from a button to find its nearest descriptive label (runner/market name).
  function extractName(btn: HTMLElement): string {
    // Sites publishing data-odd-type also mark the row up semantically: the
    // runner cell is [role="rowheader"] and carries the full, untruncated name
    // in a title attribute. Read that directly, because the ancestor walk
    // below finds the limits text first — "Max Market : 400k" lives inside the
    // same odds section as the button, so on playbro.live a click on
    // "40 Over WIW 1" matched the name "max market :" at 30% and was rejected.
    if (btn.hasAttribute("data-odd-type")) {
      const row = btn.closest('[role="listitem"], [role="row"]');
      const header = row?.querySelector('[role="rowheader"]');
      if (header) {
        const titled = header
          .querySelector("[title]")
          ?.getAttribute("title")
          ?.trim();
        if (titled) return titled;

        const aria = header.getAttribute("aria-label")?.trim();
        // e.g. "Runner: 40 Over WIW 1. Bet delay: 0 seconds"
        const m = aria?.match(/^Runner:\s*(.+?)\.\s*Bet delay:/i);
        if (m) return m[1].trim();

        const text = (header.textContent ?? "").trim();
        if (text) return text;
      }
    }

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

  // ── requireExactMatch: hover-one-click PREP/EXEC path ────────────────────────
  // Rank purely by name similarity (reuses the same normName/diceSim as above),
  // then require exact side and exact odds — no fuzzy blending for those two.
  if (requireExactMatch) {
    const byName = [...candidates].sort((a, b) => b.nameSim - a.nameSim);
    const topName = byName[0];

    if (!topName || topName.nameSim < 0.85) {
      return { status: "NOT_FOUND" };
    }
    if (topName.side !== srcSide) {
      return {
        status: "SIDE_MISMATCH",
        matchedName: topName.name,
        matchedSide: topName.side,
        matchedOdds: topName.odds,
      };
    }
    const srcOddsNum = parseFloat(srcOdds);
    const candOddsNum = parseFloat(topName.odds);
    if (isNaN(srcOddsNum) || isNaN(candOddsNum) || srcOddsNum !== candOddsNum) {
      return {
        status: "ODDS_MISMATCH",
        matchedName: topName.name,
        matchedSide: topName.side,
        matchedOdds: topName.odds,
      };
    }
    if (dryRun) {
      return {
        status: "READY",
        matchedName: topName.name,
        matchedSide: topName.side,
        matchedOdds: topName.odds,
      };
    }
    const coords = cellCenter(topName.el);
    return {
      status: "READY",
      matchedName: topName.name,
      matchedSide: topName.side,
      matchedOdds: topName.odds,
      x: coords.x,
      y: coords.y,
    };
  }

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

// ── Copy-bet: staging params per tab (for BALL_RUNNING re-stage) ─────────────
interface CopyBetStageParams {
  marketName: string;
  side: 'BACK' | 'LAY';
  oddsValue: string;
  stake: number;
  profile: ReturnType<typeof profileForType>;
  label: string;
}
const lastCopyBetStage = new Map<number, CopyBetStageParams>();

// ── Copy-bet: last-known marketId per sky-exchange hostname ───────────────────
// bxawscf.sky-exchange.com needs ?marketId=X to render the fancy-bet table.
// We capture it whenever the user visits the page so we can reuse it on navigation.
const siteMarketIds = new Map<string, string>(); // hostname → marketId

// ═════════════════════════════════════════════════════════════════════════════
// HOVER-ONE-CLICK PROTOTYPE (experimental branch)
//
// Completely separate from the copy-bet flow above and from handleSignal below —
// neither of those is modified. This block only:
//   1. Receives HOVER_ARMED from content.ts (capture only, never a click)
//   2. Preps destinations (dry-run match, logs READY/NOT_FOUND/etc, never clicks)
//   3. On admin signal, re-validates and — ONLY THEN — fires the real click
// ═════════════════════════════════════════════════════════════════════════════

interface ArmedBet {
  id: string;
  name: string;
  side: "BACK" | "LAY";
  odds: string;
  parentDomain: string;
  armedAt: number;
  executed: boolean;
}

let currentArmedBet: ArmedBet | null = null;

// SAFETY: while true, EXEC revalidates and logs WOULD_CLICK but never fires the
// real click. Set to false for live betting after a clean dry-run pass on
// vipking.site and khelking.buzz (both validated READY and produced matching
// WOULD_CLICK output for the same market/side/odds).
//
// CAUTION: strikerate365.com, cric365online.com and mgm91.net have still never
// had a dry-run pass. With this false, arming a bet whose destinations include
// one of those will send a real click on an untested site. Flip back to true
// before testing them.
const ARMED_BET_DRY_RUN = false;

type ExactMatchResult = {
  status: "READY" | "NOT_FOUND" | "SIDE_MISMATCH" | "ODDS_MISMATCH";
  matchedName?: string;
  matchedSide?: string;
  matchedOdds?: string;
  x?: number;
  y?: number;
};

// True whenever any site is designated as the hover-one-click parent — the
// signal that the legacy fill-stake-and-find-Place-Bet-button flow must never
// run, since native 1-click mode has no Place Bet button to find once engaged.
async function isOneClickHoverModeActive(): Promise<boolean> {
  const { siteConfigs } = (await chrome.storage.local.get("siteConfigs")) as {
    siteConfigs?: SiteConfig[];
  };
  return (siteConfigs ?? []).some((s) => s.parent === true);
}

// Destinations for this prototype reuse the exact same site set as copy-bet
// (active + copyEnabled) — no new site-selection concept introduced.
async function getArmedBetDestinations(): Promise<SiteConfig[]> {
  const { siteConfigs } = (await chrome.storage.local.get("siteConfigs")) as {
    siteConfigs?: SiteConfig[];
  };
  return (siteConfigs ?? []).filter((s) => s.active && s.copyEnabled);
}

function findTabForHostname(
  tabs: chrome.tabs.Tab[],
  hostname: string,
): chrome.tabs.Tab | undefined {
  return tabs.find((t) => {
    try {
      return t.url ? new URL(t.url).hostname === hostname : false;
    } catch {
      return false;
    }
  });
}

// ── PREP: dry-run match against each destination — never clicks ──────────────
async function prepArmedBet(armedBet: ArmedBet): Promise<void> {
  const destinations = await getArmedBetDestinations();
  if (!destinations.length) {
    broadcastLog("[PREP] no active+copy-enabled destinations configured", "info");
    return;
  }

  const allTabs = await chrome.tabs.query({});

  for (const dest of destinations) {
    let hostname: string;
    try {
      hostname = new URL(dest.url).hostname;
    } catch {
      continue;
    }
    // The parent is now also treated as a destination — it places its own bet
    // too, using its own SiteConfig, same as any other active+copy site.

    const tab = findTabForHostname(allTabs, hostname);
    if (!tab?.id) {
      broadcastLog(`[PREP] ${hostname} NOT_FOUND | no open tab`, "error");
      continue;
    }

    // PREP never enables/selects anything anymore — that happens once, up front,
    // via the parent-checkbox-triggered sync (syncOneClickToDestinations). Here
    // we only READ current state and fail closed if it isn't already correct.
    let oneClickVerified = true;
    let stakeVerified = true;
    if (dest.oneClickEnabled) {
      oneClickVerified = await ensureNativeOneClickEnabled(tab.id, hostname, false);
      stakeVerified = (await verifyNativeStakePresetReadOnly(tab.id, hostname, dest.stake)).verified;
    }

    const result = await chrome.scripting
      .executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        func: findMarketOddsTarget,
        args: [armedBet.name, armedBet.side, armedBet.odds, true, true],
      })
      .catch(() => null);

    const r = result?.[0]?.result as ExactMatchResult | undefined;
    if (!r) {
      broadcastLog(`[PREP] ${hostname} NOT_FOUND | script failed`, "error");
      continue;
    }

    if (dest.oneClickEnabled && !oneClickVerified) {
      broadcastLog(`[PREP] ${hostname} ONECLICK_NOT_READY | ${armedBet.name}`, "error");
      continue;
    }
    if (dest.oneClickEnabled && !stakeVerified) {
      broadcastLog(`[PREP] ${hostname} STAKE_MISMATCH | ${armedBet.name} | expected stake ${dest.stake}`, "error");
      continue;
    }

    if (r.status === "READY") {
      broadcastLog(
        `[PREP] ${hostname} READY | ${armedBet.name} | ${armedBet.side} | ${armedBet.odds}`,
        "ok",
      );
    } else {
      broadcastLog(
        `[PREP] ${hostname} ${r.status} | ${armedBet.name} | expected ${armedBet.side} ${armedBet.odds}${r.matchedOdds ? ` | found ${r.matchedSide} ${r.matchedOdds}` : ""}`,
        "info",
      );
    }
  }
}

// ── EXEC: admin-only real click, with fresh revalidation ─────────────────────
async function executeArmedBet(direction: "up" | "down"): Promise<void> {
  const armedBet = currentArmedBet;
  if (!armedBet) return; // no bet armed — nothing to do, existing handleSignal flow is unaffected

  broadcastLog(
    `[ADMIN] signal received (${direction}) — ArmedBet ${armedBet.name} | ${armedBet.side} | ${armedBet.odds}`,
    "info",
  );

  // Idempotency guard: a duplicate/near-simultaneous signal_received event must
  // not execute the same ArmedBet twice.
  if (armedBet.executed) {
    broadcastLog(`[EXEC] SKIP duplicate — ArmedBet ${armedBet.id} already executed`, "info");
    return;
  }
  armedBet.executed = true;

  const destinations = await getArmedBetDestinations();
  const allTabs = await chrome.tabs.query({});

  for (const dest of destinations) {
    let hostname: string;
    try {
      hostname = new URL(dest.url).hostname;
    } catch {
      continue;
    }
    // The parent is now also treated as a destination — see prepArmedBet.

    const tab = findTabForHostname(allTabs, hostname);
    if (!tab?.id) {
      broadcastLog(`[EXEC] SKIP ${hostname} — no open tab`, "error");
      continue;
    }

    // Read-only re-checks — EXEC never enables/modifies anything, only reads.
    // Sync (parent-checkbox-triggered) and PREP already established these should
    // already be correct; this is the final safety re-confirmation before a real click.
    if (dest.oneClickEnabled) {
      const oneClickOk = await ensureNativeOneClickEnabled(tab.id, hostname, false);
      if (!oneClickOk) {
        broadcastLog(`[EXEC] SKIP ONECLICK_NOT_READY on ${hostname}`, "error");
        continue;
      }

      const stakeCheck = await verifyNativeStakePresetReadOnly(tab.id, hostname, dest.stake);
      if (!stakeCheck.verified) {
        broadcastLog(
          `[EXEC] SKIP STAKE_MISMATCH expected=${dest.stake} current=${stakeCheck.current ?? "?"} on ${hostname}`,
          "error",
        );
        continue;
      }
    }

    broadcastLog(`[EXEC] validating ${hostname}`, "info");
    const result = await chrome.scripting
      .executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        func: findMarketOddsTarget,
        args: [armedBet.name, armedBet.side, armedBet.odds, false, true],
      })
      .catch(() => null);

    const r = result?.[0]?.result as ExactMatchResult | undefined;

    if (!r || r.status !== "READY" || r.x === undefined || r.y === undefined) {
      if (r?.status === "ODDS_MISMATCH") {
        broadcastLog(
          `[EXEC] SKIP ODDS_CHANGED expected=${armedBet.odds} current=${r?.matchedOdds ?? "?"} on ${hostname}`,
          "error",
        );
      } else {
        broadcastLog(`[EXEC] SKIP ${r?.status ?? "NOT_FOUND"} on ${hostname}`, "error");
      }
      continue;
    }

    if (ARMED_BET_DRY_RUN) {
      broadcastLog(
        `[EXEC] WOULD_CLICK ${hostname} | ${r.matchedName} | ${r.matchedSide} | ${r.matchedOdds} (dry run — no real click sent)`,
        "ok",
      );
      continue;
    }

    broadcastLog(
      `[EXEC] clicking ${hostname} | ${r.matchedName} | ${r.matchedSide} | ${r.matchedOdds}`,
      "ok",
    );

    // Mark this tab's clicks as in-flight BEFORE clicking — the old copy-bet
    // source-click-watcher (content.ts, still active on every page) can't tell
    // our own dispatched click apart from a real user click, and would otherwise
    // mirror it into an unrelated, unintended copy-bet staging on every other
    // active+copy site. Same guard handleSignal's own click step already uses.
    const tabId = tab.id;
    copyBetInFlight.add(tabId);
    setTimeout(() => copyBetInFlight.delete(tabId), 15000);

    await fireCdpClick(tab.id, { x: r.x, y: r.y });

    // Direct element click via the [data-cext] marker findMarketOddsTarget left on
    // the matched element — same fallback scheduleCopyBetInjection already uses,
    // needed because fixed-position overlays (e.g. the site's own floating
    // "1 Click Betting" panel) can sit on top of the odds cell at those exact
    // screen coordinates and silently intercept the CDP coordinate click.
    await chrome.scripting
      .executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        func: () => {
          const el = document.querySelector("[data-cext]") as HTMLElement | null;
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
  }
}

// ── Native "1 Click Betting" adapter ────────────────────────────────────────
// ONE_CLICK_CHECKBOX_SELECTORS now lives in shared/selectors.ts (imported above)
// so content.ts's parent-checkbox watcher and this file's destination sync use
// the exact same domain-specific selectors.

// Injected into MAIN world. Self-contained (no closures) since chrome.scripting
// serializes only the function body — selector/shouldEnable passed via args.
// Reads real state via the .checked DOM property, never assumes from text/markup.
async function readAndMaybeEnableOneClickInPage(
  checkboxSelector: string,
  shouldEnable: boolean,
): Promise<{ found: boolean; checkedBefore: boolean; checkedAfter: boolean; clicked: boolean }> {
  const el = document.querySelector(checkboxSelector) as HTMLInputElement | null;
  if (!el) return { found: false, checkedBefore: false, checkedAfter: false, clicked: false };

  const checkedBefore = el.checked === true;
  let clicked = false;

  if (shouldEnable && !checkedBefore) {
    el.click();
    clicked = true;
    await new Promise((r) => setTimeout(r, 150));
  }

  // Re-query — some sites re-render the control on toggle, invalidating the old node.
  const after = document.querySelector(checkboxSelector) as HTMLInputElement | null;
  const checkedAfter = after?.checked === true;

  return { found: true, checkedBefore, checkedAfter, clicked };
}

// requested = the extension's per-site oneClickEnabled setting.
// requested=false → report-only, the site's control is never touched.
// requested=true  → enable only if currently off, then verify — never assumes
// success just because a click was sent.
async function ensureNativeOneClickEnabled(
  tabId: number,
  hostname: string,
  requested: boolean,
): Promise<boolean> {
  const selector = ONE_CLICK_CHECKBOX_SELECTORS[hostname];
  if (!selector) {
    broadcastLog(`[ONECLICK] ${hostname} no adapter configured — skipped`, "info");
    return false;
  }

  broadcastLog(`[ONECLICK] ${hostname} locating native control`, "info");

  const result = await chrome.scripting
    .executeScript({
      target: { tabId },
      world: "MAIN",
      func: readAndMaybeEnableOneClickInPage,
      args: [selector, requested],
    })
    .catch(() => null);

  const r = result?.[0]?.result as
    | { found: boolean; checkedBefore: boolean; checkedAfter: boolean; clicked: boolean }
    | undefined;

  if (!r || !r.found) {
    broadcastLog(`[ONECLICK] ${hostname} control not found`, "error");
    return false;
  }

  broadcastLog(`[ONECLICK] current=${r.checkedBefore} requested=${requested}`, "info");

  if (!requested) {
    return r.checkedBefore; // report-only — site control never touched
  }
  if (r.checkedBefore) {
    return true; // already ON — nothing to do
  }

  broadcastLog(`[ONECLICK] enabling...`, "info");
  broadcastLog(`[ONECLICK] verified=${r.checkedAfter}`, r.checkedAfter ? "ok" : "error");
  return r.checkedAfter;
}

// ── Native stake-preset adapter — per-domain, confirmed DOM only ──────────────
// The site's native 1-Click mode bets whatever preset (100/500/1,000/5,000) is
// currently selected on the page, independent of our own SiteConfig.stake.
// Domains are NOT inferred from one another even when their UI looks identical —
// each entry requires its own confirmed DOM capture.
interface StakePresetAdapter {
  itemSelector: string; // each preset's wrapper element
  selectedClass: string; // class applied to the wrapper when that preset is active
  valueSelector: string; // element (relative to wrapper) holding the numeric stake
}

const STAKE_PRESET_ADAPTERS: Record<string, StakePresetAdapter> = {
  // Confirmed from mahakal365.com DOM: <div class="one-click-input-ctn">
  //   <div class="selected"><input class="one-click-input" value="100"></div>
  //   <div class=""><input class="one-click-input" value="500"></div> ...
  "www.mahakal365.com": {
    itemSelector: ".one-click-input-ctn > div",
    selectedClass: "selected",
    valueSelector: "input.one-click-input",
  },
  // Confirmed identical DOM on khelking.buzz too.
  "khelking.buzz": {
    itemSelector: ".one-click-input-ctn > div",
    selectedClass: "selected",
    valueSelector: "input.one-click-input",
  },
  // Confirmed identical DOM on www.vipking.site too.
  "www.vipking.site": {
    itemSelector: ".one-click-input-ctn > div",
    selectedClass: "selected",
    valueSelector: "input.one-click-input",
  },
};

// Injected into MAIN world. Read-only — never clicks anything.
function readSelectedStakePresetInPage(
  itemSelector: string,
  selectedClass: string,
  valueSelector: string,
): { controlFound: boolean; selected: number | null } {
  const items = Array.from(document.querySelectorAll(itemSelector));
  if (!items.length) return { controlFound: false, selected: null };

  const selectedItem = items.find((el) => el.classList.contains(selectedClass));
  if (!selectedItem) return { controlFound: true, selected: null };

  const valueEl = selectedItem.querySelector(valueSelector) as HTMLInputElement | null;
  if (!valueEl) return { controlFound: true, selected: null };

  const num = parseFloat(valueEl.value.replace(/,/g, ""));
  return { controlFound: true, selected: isNaN(num) ? null : num };
}

// Injected into MAIN world. PREP-only — clicks the preset matching targetStake
// if it isn't already selected, then re-verifies. Never called from EXEC.
async function selectStakePresetInPage(
  itemSelector: string,
  selectedClass: string,
  valueSelector: string,
  targetStake: number,
): Promise<{ controlFound: boolean; before: number | null; after: number | null; clicked: boolean }> {
  function readSelected(): number | null {
    const items = Array.from(document.querySelectorAll(itemSelector));
    const sel = items.find((el) => el.classList.contains(selectedClass));
    if (!sel) return null;
    const valueEl = sel.querySelector(valueSelector) as HTMLInputElement | null;
    if (!valueEl) return null;
    const num = parseFloat(valueEl.value.replace(/,/g, ""));
    return isNaN(num) ? null : num;
  }

  const items = Array.from(document.querySelectorAll(itemSelector)) as HTMLElement[];
  if (!items.length) return { controlFound: false, before: null, after: null, clicked: false };

  const before = readSelected();
  let clicked = false;

  if (before !== targetStake) {
    const targetItem = items.find((el) => {
      const valueEl = el.querySelector(valueSelector) as HTMLInputElement | null;
      if (!valueEl) return false;
      const num = parseFloat(valueEl.value.replace(/,/g, ""));
      return num === targetStake;
    });
    if (targetItem) {
      targetItem.click();
      clicked = true;
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  const after = readSelected();
  return { controlFound: true, before, after, clicked };
}

// PREP-only: select + verify the configured stake preset. Returns true only when
// verified matching targetStake after the attempt (never assumes success).
async function ensureNativeStakePreset(
  tabId: number,
  hostname: string,
  targetStake: number,
): Promise<boolean> {
  const adapter = STAKE_PRESET_ADAPTERS[hostname];
  if (!adapter) {
    broadcastLog(`[STAKE] ${hostname} no adapter configured — cannot verify, blocking READY`, "error");
    return false;
  }

  const result = await chrome.scripting
    .executeScript({
      target: { tabId },
      world: "MAIN",
      func: selectStakePresetInPage,
      args: [adapter.itemSelector, adapter.selectedClass, adapter.valueSelector, targetStake],
    })
    .catch(() => null);

  const r = result?.[0]?.result as
    | { controlFound: boolean; before: number | null; after: number | null; clicked: boolean }
    | undefined;

  if (!r || !r.controlFound) {
    broadcastLog(`[STAKE] ${hostname} preset control not found`, "error");
    return false;
  }

  broadcastLog(`[STAKE] ${hostname} current=${r.before ?? "?"} target=${targetStake}`, "info");
  if (r.clicked) broadcastLog(`[STAKE] ${hostname} selecting ${targetStake}...`, "info");

  const verified = r.after === targetStake;
  broadcastLog(
    `[STAKE] ${hostname} verified=${verified} (selected=${r.after ?? "?"})`,
    verified ? "ok" : "error",
  );
  return verified;
}

// EXEC-only: read-only check, never clicks/modifies the preset.
async function verifyNativeStakePresetReadOnly(
  tabId: number,
  hostname: string,
  targetStake: number,
): Promise<{ verified: boolean; current: number | null }> {
  const adapter = STAKE_PRESET_ADAPTERS[hostname];
  if (!adapter) return { verified: false, current: null };

  const result = await chrome.scripting
    .executeScript({
      target: { tabId },
      world: "MAIN",
      func: readSelectedStakePresetInPage,
      args: [adapter.itemSelector, adapter.selectedClass, adapter.valueSelector],
    })
    .catch(() => null);

  const r = result?.[0]?.result as { controlFound: boolean; selected: number | null } | undefined;
  if (!r || !r.controlFound) return { verified: false, current: null };
  return { verified: r.selected === targetStake, current: r.selected };
}

// ── Sync: parent-checkbox-triggered — the ONLY place that enables/selects ─────
// anything on destinations. Runs once when the parent's own native "1 Click
// Betting" checkbox is confirmed ON — completely independent of hover/ArmedBet.
// PREP and EXEC downstream only ever read-verify what this already set up.
async function syncOneClickToDestinations(parentHostname: string): Promise<void> {
  const destinations = (await getArmedBetDestinations()).filter((d) => d.oneClickEnabled);
  if (!destinations.length) return;

  const allTabs = await chrome.tabs.query({});

  for (const dest of destinations) {
    let hostname: string;
    try {
      hostname = new URL(dest.url).hostname;
    } catch {
      continue;
    }
    if (hostname === parentHostname) continue; // never sync the parent itself

    const tab = findTabForHostname(allTabs, hostname);
    if (!tab?.id) {
      broadcastLog(`[ONECLICK][SYNC] ${hostname} skipped — no open tab`, "error");
      continue;
    }

    broadcastLog(`[ONECLICK][SYNC] ${hostname} enabling`, "info");
    const enabled = await ensureNativeOneClickEnabled(tab.id, hostname, true);
    broadcastLog(`[ONECLICK][SYNC] ${hostname} verified=${enabled}`, enabled ? "ok" : "error");

    const stakeVerified = await ensureNativeStakePreset(tab.id, hostname, dest.stake);
    broadcastLog(`[STAKE][SYNC] ${hostname} verified=${stakeVerified}`, stakeVerified ? "ok" : "error");
  }
}

// ── Copy-bet: schedule click+fill+bet injection into a tab ───────────────────

// SAFETY: while true, copy-bet still navigates each copy site to the right
// market but never fills a stake or clicks anything — it just logs what it
// would have done. Lets a newly added site's navigation be verified without
// risking a real bet. Note this is a SEPARATE flag from ARMED_BET_DRY_RUN,
// which only covers the hover/ArmedBet path and has never gated copy-bet.
//
// Set false after the playbro.live mirrors were verified in dry run: a real
// click reported "20 Over WIW 1 | BACK | 113", the correct market, side and
// price, once the data-attribute parser landed.
//
// Still unproven at the time of flipping: whether the destination can locate
// the matching cell to click. Dry run stops before that step, so the first
// real click is the first test of it. Watch for "Copy-bet: no match" or a
// silent no-op on the copy.
const COPY_BET_DRY_RUN = false;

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
  // Guarded here rather than at the three call sites so no path can bypass it.
  if (COPY_BET_DRY_RUN) {
    broadcastLog(
      `[COPY-BET] WOULD_BET ${label} | ${marketName} | ${side} | ${oddsValue} | stake ${stake} (dry run — navigated only, nothing filled or clicked)`,
      "info",
    );
    return;
  }

  // Mark tab as in-flight so its injected click doesn't loop back.
  // 3s is enough to cover the CDP + element click; shorter window lets the
  // user manually re-click on this site to change their selection.
  copyBetInFlight.add(tabId);
  setTimeout(() => copyBetInFlight.delete(tabId), 3000);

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
    // Background tabs return {x:0, y:0} from getBoundingClientRect — fall back
    // to coords from findMarketOddsTarget which runs in the same render cycle.
    const validLive = live && live.x > 0 && live.y > 0;
    const clickX = validLive ? live!.x : coords.x;
    const clickY = validLive ? live!.y : coords.y;

    // Step 2: trusted CDP click so Angular/anti-bot guards see isTrusted=true.
    // Skip if coordinates are still (0,0) — tab is background and layout hasn't
    // rendered; the direct element click in step 3 will handle it instead.
    if (clickX > 0 && clickY > 0) {
      broadcastLog(`CLICK SENT x=${clickX} y=${clickY} → ${label}`, "info");
      try {
        await chrome.debugger.attach({ tabId }, "1.3");
        await chrome.debugger.sendCommand(
          { tabId },
          "Input.dispatchMouseEvent",
          {
            type: "mouseMoved",
            x: clickX,
            y: clickY,
            button: "none",
            clickCount: 0,
            modifiers: 0,
          } as object,
        );
        await new Promise((r) => setTimeout(r, 80));
        await chrome.debugger.sendCommand(
          { tabId },
          "Input.dispatchMouseEvent",
          {
            type: "mousePressed",
            x: clickX,
            y: clickY,
            button: "left",
            clickCount: 1,
            modifiers: 0,
          } as object,
        );
        await chrome.debugger.sendCommand(
          { tabId },
          "Input.dispatchMouseEvent",
          {
            type: "mouseReleased",
            x: clickX,
            y: clickY,
            button: "left",
            clickCount: 1,
            modifiers: 0,
          } as object,
        );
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
    } else {
      broadcastLog(
        `CLICK SENT skipped (background tab coords unavailable) → ${label}`,
        "info",
      );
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
      // Store staging params so BALL_RUNNING retry can re-open the slip
      lastCopyBetStage.set(tabId, { marketName, side, oddsValue, stake, profile, label });
    }, 1500);
  }, delayMs);
}

// ── Copy-bet: auto-navigation helpers ────────────────────────────────────────

function extractEventId(path: string): string | null {
  // First two alternatives: Angular hash routing (/#/fullmarkets/{id}) and
  // query-param routing (?eventId={id}).
  //
  // Third alternative: path-routed sites ending /{sportId}/{eventId} — the
  // playbro.live / 1luck.one / 1explay.live / anexch.vip mirrors, e.g.
  // /cricket/Zimbabwe%20W%20vs%20West%20Indies%20W/4/36103490. Without it
  // this returns null for those sites, and since handleCopyBet only builds a
  // destination url when eventId is truthy, copy-bet navigation silently
  // never runs for them. Checked against every shape already in
  // SITE_URL_REGISTRY: results are unchanged for all of them.
  const m = path.match(/(?:fullmarkets\/|eventId=)(\d+)|\/\d+\/(\d+)(?:[/?#]|$)/i);
  if (!m) return null;
  return m[1] ?? m[2] ?? null;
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

// Serialize all log writes on a single promise chain. Without this, concurrent
// callers (e.g. two overlapping prepArmedBet runs from rapid re-hovering) can
// each read chrome.storage.local's "logs" before the other's write lands,
// silently dropping whichever entry loses the race — which is exactly what
// was happening with some [PREP]/[EXEC] lines during the hover-one-click tests.
let logWriteChain: Promise<void> = Promise.resolve();

async function broadcastLog(
  text: string,
  kind: "info" | "ok" | "error" = "info",
): Promise<void> {
  const entry = { text, kind, time: new Date().toLocaleTimeString() };
  logWriteChain = logWriteChain.then(async () => {
    // Persist to storage so popup can read them even if it was closed
    const { logs } = (await chrome.storage.local.get("logs")) as {
      logs?: (typeof entry)[];
    };
    const updated = [entry, ...(logs ?? [])].slice(0, MAX_STORED_LOGS);
    await chrome.storage.local.set({ logs: updated });
    // Also push to popup if it's open
    chrome.runtime.sendMessage({ type: "LOG", ...entry }).catch(() => {});
  });
  return logWriteChain;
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
  if (msg.type === "HOVER_ARMED") {
    const name = (msg.name ?? "").trim();
    const side = msg.side as "BACK" | "LAY";
    const odds = msg.odds ?? "";
    if (!name || (side !== "BACK" && side !== "LAY") || !odds) return;

    const armedBet: ArmedBet = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      side,
      odds,
      parentDomain: msg.parentDomain ?? "",
      armedAt: Date.now(),
      executed: false,
    };
    currentArmedBet = armedBet;
    broadcastLog(`[ARMED] ${name} | ${side} | ${odds}`, "ok");
    prepArmedBet(armedBet);
  }
  if (msg.type === "PARENT_ONECLICK_CHANGED" && sender.tab?.url) {
    const hostname = (() => {
      try {
        return new URL(sender.tab!.url!).hostname;
      } catch {
        return "";
      }
    })();
    broadcastLog(`[ONECLICK][PARENT] ${hostname} changed=${msg.enabled}`, "info");
    if (msg.enabled && hostname) {
      syncOneClickToDestinations(hostname);
    }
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
