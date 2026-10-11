package com.lexis.ai;

import android.os.Bundle;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(LearningFilesPlugin.class);
        registerPlugin(ModelGatewayPlugin.class);
        registerPlugin(LearningAudioPlugin.class);
        registerPlugin(LearningReminderPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
