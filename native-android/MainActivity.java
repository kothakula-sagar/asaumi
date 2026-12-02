package com.asaumi.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Local plugins must be registered before super.onCreate()
        registerPlugin(ShareReceiverPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(DriveAuthPlugin.class);
        registerPlugin(BiometricLockPlugin.class);
        registerPlugin(ScreenGuardPlugin.class);
        registerPlugin(NetworkInfoPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
