# Rules for building this library itself.
# Rules that must reach consuming apps live in consumer-rules.pro, which is
# wired up through consumerProguardFiles in build.gradle.

-keep class org.tensorflow.lite.** { *; }
-dontwarn org.tensorflow.lite.**
