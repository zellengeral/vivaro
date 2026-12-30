#!/usr/bin/env python3
"""Aplica ao projeto Android (gerado por `npx cap add android`) tudo o que é específico do Vivaro:
plugin nativo, serviço, permissões, ícones e ecrã de arranque. Pode ser executado várias vezes."""
import glob, json, os, re, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NATIVE = ROOT / "native"
AND = ROOT / "android"
APP = AND / "app"

if not APP.exists():
    sys.exit("Pasta android/app não encontrada — corra primeiro: npx cap add android")

# Extras (embeddings no telemóvel + Health Connect). `--no-extras` ou VIVARO_EXTRAS=0 gera o APK sem eles (plano B do workflow).
_f = os.environ.get("VIVARO_EXTRAS", "all").strip().lower()
if "--no-extras" in sys.argv: _f = "0"
FL = {"ml", "hc", "qr"} if _f in ("all", "1") else (set() if _f in ("0", "", "none") else {x.strip() for x in _f.split(",")})
ML, HC, QR = "ml" in FL, "hc" in FL, "qr" in FL
EXTRAS = bool(FL)
KOTLIN_VERSION = "2.0.21"
# O Health Connect 1.1.0 (nov. 2025) exige compileSdk 36 e AGP ≥ 8.9.1; só se mexe nisto quando o HC entra no APK.
COMPILE_SDK = os.environ.get("VIVARO_COMPILE_SDK") or "36"
AGP_VERSION = os.environ.get("VIVARO_AGP_VERSION") or "8.9.1"
HC_VERSION = os.environ.get("VIVARO_HC_VERSION") or "1.1.0"          # pode ser alterada pela variável de repositório VIVARO_HC_VERSION
MEDIAPIPE_VERSION = os.environ.get("VIVARO_MEDIAPIPE_VERSION") or "0.10.21"

pkg = json.loads((ROOT / "capacitor.config.json").read_text())["appId"]
java_dir = APP / "src/main/java" / Path(*pkg.split("."))
java_dir.mkdir(parents=True, exist_ok=True)

# 1) Ficheiros Java
for f in sorted((NATIVE / "android").glob("*.java")):
    text = f.read_text().replace("__PKG__", pkg)
    (java_dir / f.name).write_text(text)
    print("java ->", java_dir / f.name)

# 1b) Extras nativos (Kotlin/Java) e registo dos plugins no MainActivity
main = java_dir / "MainActivity.java"
if EXTRAS:
    regs = []
    for f in sorted((NATIVE / "extras").glob("*")):
        if (f.name == "EmbedderPlugin.java" and not ML) or (f.name == "HealthConnectPlugin.kt" and not HC) or (f.name == "QrScanPlugin.java" and not QR): continue
        (java_dir / f.name).write_text(f.read_text().replace("__PKG__", pkg))
        print("extra ->", java_dir / f.name)
    if ML: regs.append("        registerPlugin(EmbedderPlugin.class);")
    if HC: regs.append("        registerPlugin(HealthConnectPlugin.class);")
    if QR: regs.append("        registerPlugin(QrScanPlugin.class);")
    reg = "\n".join(regs)
else:
    for n in ("EmbedderPlugin.java", "HealthConnectPlugin.kt", "QrScanPlugin.java"):
        (java_dir / n).unlink(missing_ok=True)
    reg = ""
print("extras: ML=%s HC=%s QR=%s" % (ML, HC, QR))
main.write_text(main.read_text().replace("//__EXTRA_PLUGINS__", reg))

# 2) AndroidManifest.xml
mf_path = APP / "src/main/AndroidManifest.xml"
mf = mf_path.read_text()
if "KeepAliveService" not in mf:
    perms = """
    <!-- Vivaro: lembretes nativos, despertador, serviço em segundo plano, voz, câmara -->
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />
    <uses-permission android:name="android.permission.USE_EXACT_ALARM" />
    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />
    <uses-permission android:name="android.permission.VIBRATE" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />
    <uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />
    <uses-permission android:name="com.android.alarm.permission.SET_ALARM" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
    <uses-feature android:name="android.hardware.camera" android:required="false" />
    <uses-feature android:name="android.hardware.microphone" android:required="false" />
    <queries>
        <intent><action android:name="android.speech.RecognitionService" /></intent>
        <intent><action android:name="android.media.action.IMAGE_CAPTURE" /></intent>
        <intent><action android:name="android.intent.action.VIEW" /><data android:scheme="https" /></intent>
    </queries>
"""
    comps = """
        <service
            android:name=".KeepAliveService"
            android:exported="false"
            android:foregroundServiceType="specialUse">
            <property
                android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="task_reminders" />
        </service>
        <receiver android:name=".ReminderReceiver" android:exported="false" />
        <receiver android:name=".BootReceiver" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            </intent-filter>
        </receiver>
"""
    if "</application>" not in mf or "</manifest>" not in mf:
        sys.exit("AndroidManifest.xml com formato inesperado")
    mf = mf.replace("</application>", comps + "    </application>", 1)
    mf = mf.replace("</manifest>", perms + "</manifest>", 1)
    mf_path.write_text(mf)
    print("manifest atualizado")

# 2b) Manifest dos extras: permissões de leitura do Health Connect + ecrãs de justificação exigidos pelo Android
mf = mf_path.read_text()
if HC and "health.READ_STEPS" not in mf:
    hperms = """
    <!-- Vivaro: Health Connect (só leitura) -->
    <uses-permission android:name="android.permission.health.READ_WEIGHT" />
    <uses-permission android:name="android.permission.health.READ_STEPS" />
    <uses-permission android:name="android.permission.health.READ_SLEEP" />
    <queries><package android:name="com.google.android.apps.healthdata" /></queries>
"""
    halias = """
        <activity-alias android:name="PermissionsRationaleActivity" android:exported="true" android:targetActivity=".MainActivity">
            <intent-filter><action android:name="androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" /></intent-filter>
        </activity-alias>
        <activity-alias android:name="ViewPermissionUsageActivity" android:exported="true" android:targetActivity=".MainActivity" android:permission="android.permission.START_VIEW_PERMISSION_USAGE">
            <intent-filter>
                <action android:name="android.intent.action.VIEW_PERMISSION_USAGE" />
                <category android:name="android.intent.category.HEALTH_PERMISSIONS" />
            </intent-filter>
        </activity-alias>
"""
    mf = mf.replace("</application>", halias + "    </application>", 1).replace("</manifest>", hperms + "</manifest>", 1)
    mf_path.write_text(mf); print("manifest: Health Connect")

# 2c) Gradle dos extras (Kotlin, MediaPipe, Health Connect, minSdk 26)
if EXTRAS:
    top = AND / "build.gradle"; t0 = top.read_text()
    if HC and "kotlin-gradle-plugin" not in t0:
        t1 = re.sub(r"(classpath\s+['\"]com\.android\.tools\.build:gradle:[^'\"]+['\"])", r"\1\n        classpath 'org.jetbrains.kotlin:kotlin-gradle-plugin:" + KOTLIN_VERSION + "'", t0, count=1)
        if t1 == t0: sys.exit("android/build.gradle com formato inesperado (classpath do Android Gradle Plugin não encontrado)")
        top.write_text(t1); print("gradle: plugin Kotlin")
    if HC:
        t_ = top.read_text(); t2_ = re.sub(r"(com\.android\.tools\.build:gradle:)[0-9][^'\"]*", r"\g<1>" + AGP_VERSION, t_, count=1)
        if t2_ != t_: top.write_text(t2_); print("AGP ->", AGP_VERSION)
        vg_ = AND / "variables.gradle"
        if vg_.exists():
            v_ = vg_.read_text(); v2_ = re.sub(r"compileSdkVersion\s*=\s*\d+", "compileSdkVersion = " + COMPILE_SDK, v_)
            if v2_ != v_: vg_.write_text(v2_); print("compileSdkVersion ->", COMPILE_SDK)
        gp_ = AND / "gradle.properties"; gtxt = gp_.read_text() if gp_.exists() else ""
        if "suppressUnsupportedCompileSdk" not in gtxt: gp_.write_text(gtxt.rstrip() + "\nandroid.suppressUnsupportedCompileSdk=" + COMPILE_SDK + "\n"); print("gradle.properties: suppressUnsupportedCompileSdk")
        wp_ = AND / "gradle" / "wrapper" / "gradle-wrapper.properties"
        if wp_.exists():
            w_ = wp_.read_text(); m_ = re.search(r"gradle-(\d+)\.(\d+)(?:\.(\d+))?-", w_)
            if m_ and (int(m_.group(1)), int(m_.group(2))) < (8, 11):
                wp_.write_text(re.sub(r"gradle-[0-9.]+-(bin|all)", r"gradle-8.11.1-\1", w_)); print("Gradle wrapper -> 8.11.1")
    app_g = APP / "build.gradle"; g1 = app_g.read_text()
    deps = []
    if ML: deps.append(f"    implementation 'com.google.mediapipe:tasks-text:{MEDIAPIPE_VERSION}'")
    if QR: deps.append("    implementation 'com.google.android.gms:play-services-code-scanner:16.1.0'")
    if HC: deps += [f"    implementation 'androidx.health.connect:connect-client:{HC_VERSION}'", "    implementation 'org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1'"]
    if HC and "kotlin-android" not in g1:
        g1 = re.sub(r"(apply plugin: ['\"]com\.android\.application['\"])", r"\1\napply plugin: 'kotlin-android'", g1, count=1)
        g1 = re.sub(r"\nandroid \{", "\nandroid {\n    kotlinOptions { jvmTarget = '21' }", g1, count=1)
    if ML and "noCompress" not in g1:
        g1 = re.sub(r"\nandroid \{", "\nandroid {\n    androidResources { noCompress 'tflite', 'task' }", g1, count=1)
    g1 = re.sub(r"\ndependencies \{", "\ndependencies {\n" + "\n".join(deps), g1, count=1)
    app_g.write_text(g1); print("gradle: dependências dos extras")
    vg0 = AND / "variables.gradle"
    if vg0.exists() and (HC or ML):
        v = vg0.read_text(); v2 = re.sub(r"minSdkVersion\s*=\s*\d+", "minSdkVersion = %d" % (26 if HC else 24), v)
        if v2 != v: vg0.write_text(v2); print("minSdkVersion alterado")

# 3) targetSdk 34 (evita o modo edge-to-edge obrigatório do Android 15 no WebView)
vg = AND / "variables.gradle"
if vg.exists():
    t = vg.read_text()
    t2 = re.sub(r"targetSdkVersion\s*=\s*\d+", "targetSdkVersion = 34", t)
    if t2 != t:
        vg.write_text(t2)
        print("targetSdkVersion = 34")

# 3b) Versão da app: versionCode tem de SUBIR a cada build, senão o Android recusa atualizar por cima.
#     versionCode vem de VERSION_CODE (o workflow usa o número da execução); versionName vem do package.json.
bg = APP / "build.gradle"
vcode = os.environ.get("VERSION_CODE", "").strip()
vname = json.loads((ROOT / "package.json").read_text()).get("version", "1.0")
if bg.exists():
    g = bg.read_text()
    if vcode.isdigit():
        g = re.sub(r"versionCode\s+\d+", f"versionCode {vcode}", g, count=1)
    g = re.sub(r'versionName\s+"[^"]*"', f'versionName "{vname}"', g, count=1)
    bg.write_text(g)
    print(f"versionCode={vcode or '(omissão)'} versionName={vname}")

# 4) Ícones, ícone de estado e ecrã de arranque
res_src = NATIVE / "res"
res_dst = APP / "src/main/res"
for f in res_src.rglob("*"):
    if f.is_file():
        dst = res_dst / f.relative_to(res_src)
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(f, dst)

# remove o splash.png padrão do Capacitor (substituído por drawable-nodpi/splash.xml)
for p in glob.glob(str(res_dst / "drawable*" / "splash.png")):
    os.remove(p)
    print("removido", p)

print("OK — projeto Android preparado")
