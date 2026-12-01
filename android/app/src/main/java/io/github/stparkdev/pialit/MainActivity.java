package io.github.stparkdev.pialit;

import android.os.Bundle;
import android.webkit.WebSettings;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // 앱 화면은 확대하지 않는다: 화면(롤·버튼·빈 곳)을 빠르게 두 번 누르면 확대되고, 회전하면 그 배율이 남아
        // 한 화면에 안 들어오던 문제. 확대 버튼 표시는 Capacitor가 이미 끈다. 글자 크기는 시스템 글꼴 크기를 따른다
        if (getBridge() != null) { // 웹뷰가 없는 기기는 Capacitor가 안내 화면을 띄우고 bridge가 null
            WebSettings ws = getBridge().getWebView().getSettings();
            ws.setSupportZoom(false);
        }
    }
}
