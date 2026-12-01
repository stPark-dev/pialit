package io.github.stparkdev.pialit;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 지연 측정 시험용: AAudio 저지연 스트림으로 예약한 시각에 딸깍 소리를 낸다.
 * 시각은 CLOCK_MONOTONIC ns를 문자열로 주고받는다 (JS 숫자 정밀도 보호).
 */
@CapacitorPlugin(name = "LowLatencyClick")
public class LowLatencyClickPlugin extends Plugin {

    static {
        System.loadLibrary("lowlatency");
    }

    private native String nativeStart();
    private native long nativeNow();
    private native void nativeSchedule(long[] targets);
    private native double nativeLatencyMs();
    private native void nativeStop();

    @PluginMethod
    public void start(PluginCall call) {
        JSObject r = new JSObject();
        r.put("info", nativeStart());
        call.resolve(r);
    }

    @PluginMethod
    public void now(PluginCall call) {
        JSObject r = new JSObject();
        r.put("nanos", String.valueOf(nativeNow()));
        call.resolve(r);
    }

    @PluginMethod
    public void scheduleClicks(PluginCall call) {
        int count = call.getInt("count", 12);
        if (count < 1 || count > 64) {
            call.reject("count는 1~64");
            return;
        }
        double periodMs = call.getDouble("periodMs", 750.0);
        double leadMs = call.getDouble("leadMs", 600.0);
        long base = nativeNow() + (long) (leadMs * 1e6);
        long[] t = new long[count];
        JSArray out = new JSArray();
        for (int i = 0; i < count; i++) {
            t[i] = base + (long) (i * periodMs * 1e6);
            out.put(String.valueOf(t[i]));
        }
        nativeSchedule(t);
        JSObject r = new JSObject();
        r.put("clickNanos", out);
        call.resolve(r);
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        nativeSchedule(new long[0]);
        call.resolve();
    }

    @PluginMethod
    public void latency(PluginCall call) {
        JSObject r = new JSObject();
        r.put("outputMs", nativeLatencyMs());
        call.resolve(r);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        nativeStop();
        call.resolve();
    }

    /** 앱이 백그라운드로 가면 스트림을 닫는다 (무음 렌더링으로 배터리·오디오 경로를 붙잡지 않게) */
    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        nativeStop();
    }
}
