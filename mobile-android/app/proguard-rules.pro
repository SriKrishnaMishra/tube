-keepattributes *Annotation*
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.devtube.app.player.DevTubePlayerController$PlayerJsBridge { *; }
-keep class com.devtube.app.data.** { *; }
-keepclassmembers class * extends androidx.room.RoomDatabase { *; }
-dontwarn kotlinx.serialization.**
