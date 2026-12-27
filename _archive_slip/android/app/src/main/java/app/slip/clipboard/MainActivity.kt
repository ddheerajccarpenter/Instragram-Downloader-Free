package app.slip.clipboard

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import app.slip.clipboard.core.design.SlipTheme
import app.slip.clipboard.features.clipboard.ClipboardScreen
import app.slip.clipboard.features.clipboard.ClipboardViewModel

class MainActivity : ComponentActivity() {
    private val viewModel: ClipboardViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            SlipTheme {
                ClipboardScreen(viewModel = viewModel)
            }
        }
    }
}
