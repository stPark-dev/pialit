package io.github.stparkdev.pialit;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LowLatencyClickPlugin.class); // 지연 측정 시험용 저지연 소리
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
