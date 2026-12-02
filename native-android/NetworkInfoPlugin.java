package com.asaumi.app;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.telephony.TelephonyCallback;
import android.telephony.TelephonyDisplayInfo;
import android.telephony.TelephonyManager;

import androidx.annotation.RequiresApi;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Which network the phone is really on (the web's navigator.connection only knows speed classes and
 * never says more than "4g"). Used by the Phone status card.
 *  • transport: "wifi" | "cellular" | "ethernet" | "bluetooth" | "none" | "other" | "unknown"
 *  • gen: "5G+" | "5G" | "4G+" | "4G" | "3G" | "2G" | null   (mobile data only)
 *    From TelephonyDisplayInfo (Android 12+): the same information the status bar icon uses, so 5G
 *    non-standalone (shown as LTE + an "NR" override) is reported as 5G. No extra permission is asked;
 *    if Android refuses (older phones), gen stays null and the app just says "Mobile data".
 * JS API (window.Capacitor.Plugins.NetworkInfo):
 *   getInfo() -> { transport, gen }
 *   event "change" -> { transport, gen }
 */
@CapacitorPlugin(name = "NetworkInfo")
public class NetworkInfoPlugin extends Plugin {
    private volatile int netType = TelephonyManager.NETWORK_TYPE_UNKNOWN;
    private volatile int override = 0; // TelephonyDisplayInfo.OVERRIDE_NETWORK_TYPE_NONE
    private volatile boolean haveDisplay = false;
    private Object callback = null; // TelephonyCallback (kept as Object so older Android never loads the class)

    @Override
    public void load() { register(); }

    @Override
    protected void handleOnStart() {
        super.handleOnStart();
        register();
    }

    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        unregister();
    }

    private void register() {
        if (Build.VERSION.SDK_INT < 31 || callback != null || getContext() == null) return;
        try {
            callback = Api31.register(getContext(), (type, ov) -> {
                netType = type;
                override = ov;
                haveDisplay = true;
                notifyListeners("change", info());
            });
        } catch (Throwable ignored) { callback = null; } // e.g. SecurityException on some phones
    }

    private void unregister() {
        if (Build.VERSION.SDK_INT < 31 || callback == null || getContext() == null) return;
        try { Api31.unregister(getContext(), callback); } catch (Throwable ignored) { }
        callback = null;
    }

    private String transport() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return "unknown";
            Network n = cm.getActiveNetwork();
            if (n == null) return "none";
            NetworkCapabilities c = cm.getNetworkCapabilities(n);
            if (c == null) return "unknown";
            if (c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return "wifi";
            if (c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return "cellular";
            if (c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return "ethernet";
            if (c.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH)) return "bluetooth";
            return "other";
        } catch (Throwable e) {
            return "unknown";
        }
    }

    private String gen() {
        if (!haveDisplay) return null;
        switch (override) {
            case 5: // OVERRIDE_NETWORK_TYPE_NR_ADVANCED
            case 4: // OVERRIDE_NETWORK_TYPE_NR_NSA_MMWAVE
                return "5G+";
            case 3: // OVERRIDE_NETWORK_TYPE_NR_NSA
                return "5G";
            case 1: // OVERRIDE_NETWORK_TYPE_LTE_CA
            case 2: // OVERRIDE_NETWORK_TYPE_LTE_ADVANCED_PRO
                return "4G+";
            default:
                break;
        }
        switch (netType) {
            case TelephonyManager.NETWORK_TYPE_NR:
                return "5G";
            case TelephonyManager.NETWORK_TYPE_LTE:
                return "4G";
            case 19: // NETWORK_TYPE_LTE_CA (hidden constant)
                return "4G+";
            case TelephonyManager.NETWORK_TYPE_HSPAP:
            case TelephonyManager.NETWORK_TYPE_HSPA:
            case TelephonyManager.NETWORK_TYPE_HSDPA:
            case TelephonyManager.NETWORK_TYPE_HSUPA:
            case TelephonyManager.NETWORK_TYPE_UMTS:
            case TelephonyManager.NETWORK_TYPE_EVDO_0:
            case TelephonyManager.NETWORK_TYPE_EVDO_A:
            case TelephonyManager.NETWORK_TYPE_EVDO_B:
            case TelephonyManager.NETWORK_TYPE_EHRPD:
            case TelephonyManager.NETWORK_TYPE_TD_SCDMA:
                return "3G";
            case TelephonyManager.NETWORK_TYPE_GPRS:
            case TelephonyManager.NETWORK_TYPE_EDGE:
            case TelephonyManager.NETWORK_TYPE_CDMA:
            case TelephonyManager.NETWORK_TYPE_1xRTT:
            case TelephonyManager.NETWORK_TYPE_IDEN:
            case TelephonyManager.NETWORK_TYPE_GSM:
                return "2G";
            default:
                return null;
        }
    }

    private JSObject info() {
        JSObject r = new JSObject();
        String t = transport();
        r.put("transport", t);
        String g = "cellular".equals(t) ? gen() : null;
        if (g != null) r.put("gen", g);
        return r;
    }

    @PluginMethod
    public void getInfo(PluginCall call) {
        call.resolve(info());
    }

    interface DisplayListener { void on(int networkType, int overrideType); }

    @RequiresApi(31)
    private static final class Api31 {
        static Object register(Context ctx, DisplayListener l) {
            TelephonyManager tm = ctx.getSystemService(TelephonyManager.class);
            if (tm == null) return null;
            Cb cb = new Cb(l);
            tm.registerTelephonyCallback(ctx.getMainExecutor(), cb);
            return cb;
        }

        static void unregister(Context ctx, Object cb) {
            TelephonyManager tm = ctx.getSystemService(TelephonyManager.class);
            if (tm != null) tm.unregisterTelephonyCallback((TelephonyCallback) cb);
        }

        static final class Cb extends TelephonyCallback implements TelephonyCallback.DisplayInfoListener {
            private final DisplayListener l;
            Cb(DisplayListener l) { this.l = l; }
            @Override
            public void onDisplayInfoChanged(TelephonyDisplayInfo info) {
                l.on(info.getNetworkType(), info.getOverrideNetworkType());
            }
        }
    }
}
