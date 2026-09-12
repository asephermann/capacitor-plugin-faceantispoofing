# Rules consuming apps inherit automatically via consumerProguardFiles.
# Without these, an app that enables R8/minify can strip TensorFlow Lite and
# crash only in release builds.

-keep class org.tensorflow.lite.** { *; }
-keepclassmembers class org.tensorflow.lite.** { *; }
-dontwarn org.tensorflow.lite.**

# TFLite reaches its native layer through JNI.
-keepclasseswithmembernames class * {
    native <methods>;
}

# Capacitor resolves plugin methods reflectively.
-keep class io.github.asephermann.plugins.faceantispoofing.FaceAntiSpoofingPlugin { *; }
