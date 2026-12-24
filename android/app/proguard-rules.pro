# The native library finds these by name (JNI). Do not rename or strip them.
-keepclasseswithmembernames class * {
    native <methods>;
}
# The rightkit-android module ships its own consumer rules (RightKitNative, RightKitKeystore, RightKitBridgeException,
# vault.NativeVault).
