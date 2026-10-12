const { withDangerousMod, withMainApplication } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const MARKER = '// withNativeTap: NativeTapPackage registered';

const MODULE_KT = `package com.cricketbetting.app

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.MotionEvent
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class NativeTapModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "NativeTap"

    @ReactMethod
    fun tapAt(x: Double, y: Double) {
        val activity = currentActivity ?: return
        Handler(Looper.getMainLooper()).post {
            val downTime = SystemClock.uptimeMillis()
            val fx = x.toFloat()
            val fy = y.toFloat()
            val down = MotionEvent.obtain(downTime, downTime, MotionEvent.ACTION_DOWN, fx, fy, 0)
            val up   = MotionEvent.obtain(downTime, downTime + 80L, MotionEvent.ACTION_UP, fx, fy, 0)
            val root = activity.window.decorView
            root.dispatchTouchEvent(down)
            root.postDelayed({
                root.dispatchTouchEvent(up)
                down.recycle()
                up.recycle()
            }, 80)
        }
    }
}
`;

const PACKAGE_KT = `package com.cricketbetting.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class NativeTapPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(NativeTapModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
`;

const withNativeTap = (config) => {
  // Write Kotlin source files into the Android project during prebuild
  config = withDangerousMod(config, [
    'android',
    (cfg) => {
      const pkgDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app/src/main/java/com/cricketbetting/app'
      );
      fs.mkdirSync(pkgDir, { recursive: true });
      fs.writeFileSync(path.join(pkgDir, 'NativeTapModule.kt'), MODULE_KT);
      fs.writeFileSync(path.join(pkgDir, 'NativeTapPackage.kt'), PACKAGE_KT);
      return cfg;
    },
  ]);

  // Register NativeTapPackage in MainApplication.getPackages()
  config = withMainApplication(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') {
      throw new Error('withNativeTap only supports Kotlin MainApplication.');
    }
    let contents = cfg.modResults.contents;
    if (contents.includes(MARKER)) return cfg;

    // Insert before the closing of getPackages()
    contents = contents.replace(
      /(val packages = PackageList\(this\)\.packages.*?)(^\s*return packages)/ms,
      `$1      packages.add(NativeTapPackage()) ${MARKER}\n$2`
    );
    cfg.modResults.contents = contents;
    return cfg;
  });

  return config;
};

module.exports = withNativeTap;
