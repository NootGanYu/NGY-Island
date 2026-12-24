-keep class com.ngyisland.mobile.shared.** { *; }
-keepclassmembers class * {
    @kotlinx.serialization.Serializable *;
}
