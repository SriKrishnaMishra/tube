package com.devtube.app

import android.Manifest
import android.app.PictureInPictureParams
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Rational
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Explore
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.School
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import com.devtube.app.network.RealtimeConnectionState
import com.devtube.app.player.DevTubePlayerController
import com.devtube.app.ui.components.MiniPlayerBar
import com.devtube.app.ui.screens.CoWatchAndSyncScreen
import com.devtube.app.ui.screens.CreatorsScreen
import com.devtube.app.ui.screens.ExploreScreen
import com.devtube.app.ui.screens.SearchAndAiScreen
import com.devtube.app.ui.screens.StudyScreen
import com.devtube.app.ui.screens.WatchPlayerSheet
import com.devtube.app.ui.theme.DevTubeStudioTheme
import com.devtube.app.ui.theme.LocalStudioPalette
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {

    private val viewModel: DevTubeViewModel by viewModels()

    private val notificationPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ -> }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        lifecycle.addObserver(viewModel.syncManager)

        requestNotificationPermissionIfNeeded()
        registerFirebaseTokenIfConfigured()
        handleIncomingIntent(intent)

        setContent {
            val uiState by viewModel.uiState.collectAsState()
            val playerState by DevTubePlayerController.state.collectAsState()
            val connectionState by viewModel.connectionState.collectAsState()
            val videos by viewModel.videosFlow.collectAsState()
            val watchHistory by viewModel.watchHistoryFlow.collectAsState()
            val flashcards by viewModel.flashcardsFlow.collectAsState()
            val roadmaps by viewModel.roadmapsFlow.collectAsState()
            val notifications by viewModel.notificationsFlow.collectAsState()

            DevTubeStudioTheme(darkTheme = uiState.isDarkTheme) {
                DevTubeRootApp(
                    uiState = uiState,
                    playerState = playerState,
                    connectionState = connectionState,
                    videos = videos,
                    watchHistory = watchHistory,
                    flashcards = flashcards,
                    roadmaps = roadmaps,
                    notifications = notifications,
                    viewModel = viewModel,
                    onEnterPip = { enterVideoPipMode() }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        val st = DevTubePlayerController.state.value
        if (st.activeVideo != null && st.isPlaying && st.isPlayerExpanded) {
            enterVideoPipMode()
        }
    }

    override fun onPictureInPictureModeChanged(
        isInPictureInPictureMode: Boolean,
        newConfig: Configuration
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        DevTubePlayerController.setInPipMode(isInPictureInPictureMode)
    }

    private fun enterVideoPipMode() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
        ) {
            val params = PictureInPictureParams.Builder()
                .setAspectRatio(Rational(16, 9))
                .build()
            enterPictureInPictureMode(params)
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    private fun registerFirebaseTokenIfConfigured() {
        try {
            if (FirebaseApp.getApps(this).isNotEmpty()) {
                FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
                    if (!token.isNullOrBlank()) {
                        lifecycleScope.launch {
                            viewModel.apiClient.registerFcmToken(token)
                        }
                    }
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return
        if (intent.action == Intent.ACTION_SEND && intent.type == "text/plain") {
            val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
            if (sharedText.isNotBlank()) {
                viewModel.playVideoByUrlOrId(sharedText)
            }
            return
        }

        val data: Uri = intent.data ?: return
        when (data.scheme) {
            "devtube" -> {
                when (data.host) {
                    "room" -> {
                        val roomId = data.pathSegments.firstOrNull().orEmpty()
                        if (roomId.isNotBlank()) viewModel.joinCoWatchRoom(roomId)
                    }
                    "watch" -> {
                        val v = data.getQueryParameter("v").orEmpty()
                        val t = data.getQueryParameter("t")?.toIntOrNull() ?: 0
                        if (v.isNotBlank()) viewModel.playVideoByUrlOrId(v, t)
                    }
                }
            }
            "http", "https" -> {
                val room = data.getQueryParameter("room").orEmpty()
                val v = data.getQueryParameter("v").orEmpty()
                val t = data.getQueryParameter("t")?.toIntOrNull() ?: 0
                when {
                    room.isNotBlank() -> viewModel.joinCoWatchRoom(room)
                    v.isNotBlank() -> viewModel.playVideoByUrlOrId(v, t)
                    else -> {
                        val extracted = viewModel.apiClient.extractYouTubeVideoId(data.toString())
                        if (extracted != null) viewModel.playVideoByUrlOrId(extracted, t)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DevTubeRootApp(
    uiState: MainUiState,
    playerState: com.devtube.app.player.PlayerUiState,
    connectionState: RealtimeConnectionState,
    videos: List<com.devtube.app.data.VideoItemDto>,
    watchHistory: List<com.devtube.app.data.WatchProgressDto>,
    flashcards: List<com.devtube.app.data.FlashcardDto>,
    roadmaps: List<com.devtube.app.data.RoadmapDto>,
    notifications: List<com.devtube.app.data.NotificationEntity>,
    viewModel: DevTubeViewModel,
    onEnterPip: () -> Unit
) {
    val palette = LocalStudioPalette.current
    var selectedTab by rememberSaveable { mutableIntStateOf(0) }
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(uiState.statusBanner) {
        val msg = uiState.statusBanner
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            viewModel.clearStatusBanner()
        }
    }

    if (playerState.activeVideo != null && (playerState.isPlayerExpanded || playerState.isInPipMode)) {
        BackHandler(enabled = !playerState.isInPipMode) {
            DevTubePlayerController.minimizePlayer()
        }
        WatchPlayerSheet(
            playerState = playerState,
            uiState = uiState,
            onEnterPip = onEnterPip,
            onMinimize = { DevTubePlayerController.minimizePlayer() },
            onPlayVideo = { viewModel.playVideo(it) },
            onToggleSave = { viewModel.toggleBookmark(it) },
            onToggleLike = { viewModel.toggleLike(it) },
            onGenerateAiSummary = { viewModel.generateAiVideoSummaryAndFlashcards(it) }
        )
        return
    }

    val unreadCount = remember(notifications) { notifications.count { !it.isRead } }

    Scaffold(
        containerColor = palette.canvas,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            Surface(color = palette.chrome) {
                Column {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(26.dp)
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(palette.azure),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = "DT",
                                    color = Color.White,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                            Text(
                                text = "DevTube Studio",
                                color = palette.textPrimary,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                            val dotColor = when (connectionState) {
                                RealtimeConnectionState.CONNECTED -> palette.liveGreen
                                RealtimeConnectionState.CONNECTING -> palette.streakAmber
                                RealtimeConnectionState.OFFLINE -> palette.errorRed
                            }
                            Box(
                                modifier = Modifier
                                    .size(7.dp)
                                    .clip(CircleShape)
                                    .background(dotColor)
                            )
                        }

                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(onClick = { viewModel.setShowNotificationsSheet(true) }) {
                                Box {
                                    Icon(
                                        imageVector = Icons.Outlined.Notifications,
                                        contentDescription = "Notifications",
                                        tint = palette.textPrimary
                                    )
                                    if (unreadCount > 0) {
                                        Box(
                                            modifier = Modifier
                                                .align(Alignment.TopEnd)
                                                .size(8.dp)
                                                .clip(CircleShape)
                                                .background(palette.azure)
                                        )
                                    }
                                }
                            }
                        }
                    }
                    HorizontalDivider(thickness = 1.dp, color = palette.hairline)
                }
            }
        },
        bottomBar = {
            Column {
                if (playerState.activeVideo != null) {
                    MiniPlayerBar(
                        playerState = playerState,
                        onExpand = { DevTubePlayerController.expandPlayer() },
                        onTogglePlay = { DevTubePlayerController.togglePlayPause() },
                        onClose = { DevTubePlayerController.closePlayer() }
                    )
                }
                HorizontalDivider(thickness = 1.dp, color = palette.hairline)
                NavigationBar(
                    containerColor = palette.chrome,
                    tonalElevation = 0.dp
                ) {
                    val navItems = listOf(
                        "Explore" to Icons.Outlined.Explore,
                        "Search" to Icons.Outlined.Search,
                        "Creators" to Icons.Outlined.Groups,
                        "Study" to Icons.Outlined.School,
                        "Co-Watch" to Icons.Outlined.Group
                    )
                    navItems.forEachIndexed { idx, (label, icon) ->
                        NavigationBarItem(
                            selected = selectedTab == idx,
                            onClick = { selectedTab = idx },
                            icon = { Icon(icon, contentDescription = label, modifier = Modifier.size(20.dp)) },
                            label = { Text(label, fontSize = 11.sp) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = palette.azure,
                                selectedTextColor = palette.azure,
                                unselectedIconColor = palette.textSecondary,
                                unselectedTextColor = palette.textSecondary,
                                indicatorColor = palette.elevated
                            )
                        )
                    }
                }
            }
        }
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            when (selectedTab) {
                0 -> ExploreScreen(
                    uiState = uiState,
                    videos = videos,
                    watchHistory = watchHistory,
                    onSelectDomain = viewModel::selectDomain,
                    onSelectCategory = viewModel::selectCategory,
                    onSelectRoleTrack = viewModel::selectRoleTrack,
                    onRefreshLiveUploads = viewModel::refreshLiveUploads,
                    onPlayVideo = { viewModel.playVideo(it) },
                    onToggleSave = viewModel::toggleBookmark,
                    onToggleLike = viewModel::toggleLike
                )
                1 -> SearchAndAiScreen(
                    uiState = uiState,
                    allVideos = videos,
                    onSearch = viewModel::searchYouTube,
                    onPasteAndPlay = { viewModel.playVideoByUrlOrId(it) },
                    onCurateAi = viewModel::curateWithGroq,
                    onPlayVideo = { viewModel.playVideo(it) },
                    onToggleSave = viewModel::toggleBookmark,
                    onToggleLike = viewModel::toggleLike
                )
                2 -> CreatorsScreen(
                    uiState = uiState,
                    onOpenChannel = viewModel::openChannelHub,
                    onCloseChannel = viewModel::closeChannelHub,
                    onPlayVideo = { viewModel.playVideo(it) },
                    onToggleSave = viewModel::toggleBookmark,
                    onToggleLike = viewModel::toggleLike
                )
                3 -> StudyScreen(
                    roadmaps = roadmaps,
                    flashcards = flashcards,
                    studyStreak = uiState.studyStreak,
                    onToggleRoadmapStep = viewModel::toggleRoadmapStep,
                    onReviewFlashcard = viewModel::reviewFlashcard,
                    onPlayVideo = { viewModel.playVideo(it) }
                )
                4 -> CoWatchAndSyncScreen(
                    uiState = uiState,
                    connectionState = connectionState,
                    onCreateCoWatchRoom = viewModel::createCoWatchRoom,
                    onJoinCoWatchRoom = viewModel::joinCoWatchRoom,
                    onLeaveCoWatchRoom = viewModel::leaveCoWatchRoom,
                    onPushCloudSync = viewModel::pushCloudSync,
                    onPullCloudSync = viewModel::pullCloudSync,
                    onExportPortableToken = viewModel::exportPortableToken,
                    onImportPortableToken = viewModel::importPortableToken,
                    onUpdateLiveSiteUrl = viewModel::updateLiveSiteUrl,
                    onToggleBackgroundAudio = viewModel::toggleBackgroundAudio,
                    onToggleTheme = viewModel::toggleTheme
                )
            }
        }
    }

    if (uiState.showNotificationsSheet) {
        ModalBottomSheet(
            onDismissRequest = { viewModel.setShowNotificationsSheet(false) },
            containerColor = palette.chrome
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Live Notifications",
                        color = palette.textPrimary,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    TextButton(onClick = viewModel::clearAllNotifications) {
                        Text("Clear all", color = palette.azure, fontSize = 12.sp)
                    }
                }
                if (notifications.isEmpty()) {
                    Text(
                        text = "No live sync or creator upload alerts yet.",
                        color = palette.textSecondary,
                        fontSize = 13.sp,
                        modifier = Modifier.padding(bottom = 24.dp)
                    )
                } else {
                    LazyColumn(
                        modifier = Modifier.height(300.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        items(notifications, key = { it.id }) { n ->
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = palette.surface,
                                border = BorderStroke(1.dp, palette.hairline)
                            ) {
                                Column(modifier = Modifier.padding(10.dp)) {
                                    Text(
                                        text = n.title,
                                        color = palette.textPrimary,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    Text(
                                        text = n.message,
                                        color = palette.textSecondary,
                                        fontSize = 12.sp
                                    )
                                }
                            }
                        }
                    }
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }
}
