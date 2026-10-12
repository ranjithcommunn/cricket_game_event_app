const { withMainActivity } = require('expo/config-plugins');

const MARKER = '// withVolumeButtons: dispatchKeyEvent override';

const IMPORTS = [
  'import android.view.KeyEvent',
  'import com.facebook.react.bridge.ReactContext',
  'import com.facebook.react.modules.core.DeviceEventManagerModule',
];

const OVERRIDE_METHOD = `
  ${MARKER}
  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (event.action == KeyEvent.ACTION_DOWN &&
        (event.keyCode == KeyEvent.KEYCODE_VOLUME_UP || event.keyCode == KeyEvent.KEYCODE_VOLUME_DOWN)) {
      val direction = if (event.keyCode == KeyEvent.KEYCODE_VOLUME_UP) "up" else "down"
      val reactContext = reactDelegate?.reactHost?.currentReactContext as? ReactContext
      reactContext
        ?.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        ?.emit("VolumeButtonPressed", direction)
      return true
    }
    return super.dispatchKeyEvent(event)
  }
`;

// Patches the generated MainActivity.kt on every prebuild to intercept the
// hardware volume keys and emit a JS event instead of changing system
// volume. Android-only — iOS has no public API for this (see
// TECHNICAL_DESIGN.md). Idempotent: skips if the marker is already present,
// since `expo prebuild` regenerates this file from scratch each time anyway.
const withVolumeButtons = (config) => {
  return withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') {
      throw new Error('withVolumeButtons only supports Kotlin MainActivity (Expo default).');
    }

    let contents = cfg.modResults.contents;

    if (contents.includes(MARKER)) {
      return cfg;
    }

    for (const importLine of IMPORTS) {
      if (!contents.includes(importLine)) {
        contents = contents.replace(/package .*\n/, (match) => `${match}${importLine}\n`);
      }
    }

    // Insert the override just before the class's final closing brace.
    const lastBraceIndex = contents.lastIndexOf('}');
    contents = `${contents.slice(0, lastBraceIndex)}${OVERRIDE_METHOD}\n${contents.slice(lastBraceIndex)}`;

    cfg.modResults.contents = contents;
    return cfg;
  });
};

module.exports = withVolumeButtons;
