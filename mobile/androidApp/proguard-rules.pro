# ngy-island Android Release R8 / ProGuard 规则（Ticket 25 轻量发布）
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keep class com.ngyisland.mobile.shared.sync.** { *; }
-keep class com.ngyisland.mobile.shared.domain.** { *; }
-keep class com.ngyisland.mobile.shared.db.** { *; }
-dontwarn kotlinx.serialization.**
-dontwarn io.ktor.**
