package com.devtube.app.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudDone
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.FileDownload
import androidx.compose.material.icons.outlined.FileUpload
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devtube.app.MainUiState
import com.devtube.app.data.BlockRuleDto
import com.devtube.app.data.SocialProfileDto
import com.devtube.app.network.RealtimeConnectionState
import com.devtube.app.network.RealtimeTransportMode
import com.devtube.app.ui.components.StudioBadge
import com.devtube.app.ui.components.StudioPill
import com.devtube.app.ui.theme.LocalStudioPalette
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun CoWatchAndSyncScreen(
    uiState: MainUiState,
    connectionState: RealtimeConnectionState,
    transportMode: RealtimeTransportMode,
    blockRules: List<BlockRuleDto>,
    onCreateCoWatchRoom: () -> Unit,
    onJoinCoWatchRoom: (String) -> Unit,
    onLeaveCoWatchRoom: () -> Unit,
    onPushCloudSync: (String) -> Unit,
    onPullCloudSync: (String) -> Unit,
    onExportPortableToken: suspend () -> String,
    onImportPortableToken: (String) -> Unit,
    onUpdateLiveSiteUrl: (String) -> Unit,
    onToggleBackgroundAudio: () -> Unit,
    onToggleTheme: () -> Unit,
    onAddBlockRule: (String, String) -> Unit,
    onDeleteBlockRule: (String) -> Unit,
    onExportVaultJson: suspend () -> String,
    onImportVaultJson: (String) -> Unit,
    onSaveSocialProfile: (SocialProfileDto) -> Unit,
    onSaveSupabaseSettings: (String, String) -> Unit,
    onSignInSupabase: (String, String) -> Unit,
    onSignUpSupabase: (String, String) -> Unit,
    onSendSupabaseMagicLink: (String) -> Unit,
    onSignOutSupabase: () -> Unit,
    onPushSupabaseSync: () -> Unit,
    onPullSupabaseSync: () -> Unit
) {
    val palette = LocalStudioPalette.current
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var roomIdInput by remember { mutableStateOf("") }
    var syncCodeInput by remember(uiState.syncCode) { mutableStateOf(uiState.syncCode) }
    var tokenInput by remember { mutableStateOf("") }
    var serverUrlInput by remember(uiState.liveSiteUrl) { mutableStateOf(uiState.liveSiteUrl) }

    // Content Blocking Rules state
    var blockRuleType by remember { mutableStateOf("keyword") }
    var blockRuleValue by remember { mutableStateOf("") }

    // Vault Backup state
    var vaultStatusMessage by remember { mutableStateOf<String?>(null) }
    var showPasteVaultDialog by remember { mutableStateOf(false) }
    var pasteVaultDraft by remember { mutableStateOf("") }

    // Social Profile state
    var profileName by remember(uiState.socialProfile.displayName) { mutableStateOf(uiState.socialProfile.displayName) }
    var profileHandle by remember(uiState.socialProfile.handle) { mutableStateOf(uiState.socialProfile.handle) }
    var profileRole by remember(uiState.socialProfile.role) { mutableStateOf(uiState.socialProfile.role) }
    var profileCity by remember(uiState.socialProfile.cityOrCountry) { mutableStateOf(uiState.socialProfile.cityOrCountry) }

    // Supabase Config & Auth state
    var showSupabaseConfig by remember { mutableStateOf(!uiState.supabaseConfig.configured) }
    var sbUrlInput by remember(uiState.supabaseConfig.url) { mutableStateOf(uiState.supabaseConfig.url) }
    var sbAnonKeyInput by remember(uiState.supabaseConfig.anonKey) { mutableStateOf(uiState.supabaseConfig.anonKey) }
    var sbEmailInput by remember(uiState.supabaseConfig.email) { mutableStateOf(uiState.supabaseConfig.email) }
    var sbPasswordInput by remember { mutableStateOf("") }

    val exportVaultLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/json")
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            try {
                val payload = onExportVaultJson()
                withContext(Dispatchers.IO) {
                    context.contentResolver.openOutputStream(uri)?.use { out ->
                        out.write(payload.toByteArray(Charsets.UTF_8))
                    }
                }
                vaultStatusMessage = "Exported DevTube Vault JSON successfully."
            } catch (e: Exception) {
                vaultStatusMessage = "Export failed: ${e.message ?: "unknown error"}"
            }
        }
    }

    val importVaultLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            try {
                val raw = withContext(Dispatchers.IO) {
                    context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }.orEmpty()
                }
                if (raw.isBlank()) {
                    vaultStatusMessage = "Selected JSON file was empty."
                } else {
                    onImportVaultJson(raw)
                    vaultStatusMessage = "Vault JSON loaded and merged."
                }
            } catch (e: Exception) {
                vaultStatusMessage = "Import failed: ${e.message ?: "unknown error"}"
            }
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // 1. Live Co-Watch Study Rooms
        item {
            Surface(
                shape = RoundedCornerShape(8.dp),
                color = palette.surface,
                border = BorderStroke(1.dp, palette.hairline)
            ) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = "Co-Watch Live Study Rooms",
                        color = palette.textPrimary,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    val room = uiState.coWatchRoom
                    if (room != null) {
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = palette.elevated,
                            border = BorderStroke(1.dp, palette.liveGreen)
                        ) {
                            Column(
                                modifier = Modifier.padding(10.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text(
                                    text = "Room ${room.roomId} (${if (uiState.isCoWatchHost) "Host" else "Viewer"})",
                                    color = palette.liveGreen,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                                Text(
                                    text = "Video: ${room.videoId} · State: ${room.playbackState} · Seq #${room.sequence}",
                                    color = palette.textSecondary,
                                    fontSize = 11.sp
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedButton(
                                        onClick = {
                                            clipboard.setText(AnnotatedString("devtube://room/${room.roomId}"))
                                        },
                                        shape = RoundedCornerShape(6.dp)
                                    ) {
                                        Text("Copy Invite Link", fontSize = 12.sp)
                                    }
                                    Button(
                                        onClick = onLeaveCoWatchRoom,
                                        shape = RoundedCornerShape(6.dp),
                                        colors = ButtonDefaults.buttonColors(containerColor = palette.errorRed)
                                    ) {
                                        Text("Leave Room", fontSize = 12.sp, color = Color.White)
                                    }
                                }
                            }
                        }
                    } else {
                        Button(
                            onClick = onCreateCoWatchRoom,
                            shape = RoundedCornerShape(6.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.azure),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Host New Co-Watch Room", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            OutlinedTextField(
                                value = roomIdInput,
                                onValueChange = { roomIdInput = it },
                                placeholder = { Text("Enter Room Code (e.g. DEV-A1B2)", fontSize = 12.sp) },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = palette.azure,
                                    unfocusedBorderColor = palette.hairline,
                                    focusedTextColor = palette.textPrimary,
                                    unfocusedTextColor = palette.textPrimary
                                )
                            )
                            Button(
                                onClick = { if (roomIdInput.isNotBlank()) onJoinCoWatchRoom(roomIdInput) },
                                shape = RoundedCornerShape(6.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = palette.azure)
                            ) {
                                Text("Join", fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }

        // 2. Real-Time Sync Transport & Native Controls
        item {
            Surface(
                shape = RoundedCornerShape(8.dp),
                color = palette.surface,
                border = BorderStroke(1.dp, palette.hairline)
            ) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Real-Time Sync & Native Controls",
                            color = palette.textPrimary,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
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
                            Text(
                                text = connectionState.name,
                                color = dotColor,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Active Transport Mode",
                            color = palette.textSecondary,
                            fontSize = 12.sp
                        )
                        val modeColor = when (transportMode) {
                            RealtimeTransportMode.SSE_STREAM -> palette.liveGreen
                            RealtimeTransportMode.ADAPTIVE_POLLING -> palette.azure
                            RealtimeTransportMode.IDLE -> palette.textSecondary
                        }
                        StudioBadge(label = transportMode.name, color = modeColor)
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        OutlinedTextField(
                            value = serverUrlInput,
                            onValueChange = { serverUrlInput = it },
                            label = { Text("Sync Backend URL (Netlify / Cloudflare / LAN)", fontSize = 11.sp) },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = palette.azure,
                                unfocusedBorderColor = palette.hairline,
                                focusedTextColor = palette.textPrimary,
                                unfocusedTextColor = palette.textPrimary
                            )
                        )
                        Button(
                            onClick = { onUpdateLiveSiteUrl(serverUrlInput) },
                            shape = RoundedCornerShape(6.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.azure)
                        ) {
                            Text("Save", fontSize = 12.sp)
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Background Audio & Lock-Screen Controls",
                                color = palette.textPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium
                            )
                            Text(
                                text = "Keep lectures playing with screen off via MediaSession",
                                color = palette.textSecondary,
                                fontSize = 11.sp
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        Switch(
                            checked = uiState.backgroundAudioEnabled,
                            onCheckedChange = { onToggleBackgroundAudio() }
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Dark Figma Studio Canvas",
                                color = palette.textPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium
                            )
                            Text(
                                text = "Toggle between #0D0D0F Dark and #F5F5F7 Light",
                                color = palette.textSecondary,
                                fontSize = 11.sp
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        Switch(
                            checked = uiState.isDarkTheme,
                            onCheckedChange = { onToggleTheme() }
                        )
                    }
                }
            }
        }

        // 3. Cross-Device 6-Char Code & Portable Token Sync
        item {
            Surface(
                shape = RoundedCornerShape(8.dp),
                color = palette.surface,
                border = BorderStroke(1.dp, palette.hairline)
            ) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = "6-Char Cloud Code & Portable Token Sync",
                        color = palette.textPrimary,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    OutlinedTextField(
                        value = syncCodeInput,
                        onValueChange = { syncCodeInput = it.uppercase() },
                        label = { Text("6-Char Sync Code (e.g. DT-94F2)", fontSize = 11.sp) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = palette.azure,
                            unfocusedBorderColor = palette.hairline,
                            focusedTextColor = palette.textPrimary,
                            unfocusedTextColor = palette.textPrimary
                        )
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = { onPushCloudSync(syncCodeInput) },
                            shape = RoundedCornerShape(6.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.azure),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Push to Cloud", fontSize = 12.sp)
                        }
                        OutlinedButton(
                            onClick = { onPullCloudSync(syncCodeInput) },
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Pull & Merge", fontSize = 12.sp)
                        }
                    }

                    OutlinedTextField(
                        value = tokenInput,
                        onValueChange = { tokenInput = it },
                        placeholder = { Text("Paste Portable Sync Token or ?profileSync= URL", fontSize = 11.sp) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = palette.azure,
                            unfocusedBorderColor = palette.hairline,
                            focusedTextColor = palette.textPrimary,
                            unfocusedTextColor = palette.textPrimary
                        )
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = {
                                scope.launch {
                                    val tok = onExportPortableToken()
                                    clipboard.setText(AnnotatedString(tok))
                                }
                            },
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Copy Token", fontSize = 12.sp)
                        }
                        Button(
                            onClick = {
                                if (tokenInput.isNotBlank()) {
                                    onImportPortableToken(tokenInput)
                                    tokenInput = ""
                                }
                            },
                            shape = RoundedCornerShape(6.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.azure),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Import Token", fontSize = 12.sp)
                        }
                    }
                }
            }
        }

        // 4. Optional Supabase Cloud Auth & Sync
        item {
            val cfg = uiState.supabaseConfig
            Surface(
                shape = RoundedCornerShape(8.dp),
                color = palette.surface,
                border = BorderStroke(1.dp, palette.hairline)
            ) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(
                                imageVector = if (cfg.configured) Icons.Outlined.CloudDone else Icons.Outlined.CloudOff,
                                contentDescription = null,
                                tint = if (cfg.authenticated) palette.liveGreen else if (cfg.configured) palette.azure else palette.streakAmber,
                                modifier = Modifier.size(18.dp)
                            )
                            Text(
                                text = "Supabase Cloud Auth & Sync",
                                color = palette.textPrimary,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        val statusBadgeText = when {
                            cfg.authenticated -> "Cloud Linked"
                            cfg.configured -> "Configured"
                            else -> "Local-Only / Unconfigured"
                        }
                        val statusBadgeColor = when {
                            cfg.authenticated -> palette.liveGreen
                            cfg.configured -> palette.azure
                            else -> palette.streakAmber
                        }
                        StudioBadge(label = statusBadgeText, color = statusBadgeColor)
                    }

                    Text(
                        text = "Optional: link your own Supabase project to sync watch history, flashcards, Q&A comments, and follows. Leave blank to stay 100% local-only.",
                        color = palette.textSecondary,
                        fontSize = 11.sp
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { showSupabaseConfig = !showSupabaseConfig },
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Supabase Project Endpoint",
                            color = palette.textPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium
                        )
                        Text(
                            text = if (showSupabaseConfig) "Hide Config" else "Edit Config",
                            color = palette.azure,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }

                    if (showSupabaseConfig) {
                        OutlinedTextField(
                            value = sbUrlInput,
                            onValueChange = { sbUrlInput = it },
                            label = { Text("Supabase URL (https://xxx.supabase.co)", fontSize = 11.sp) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = palette.azure,
                                unfocusedBorderColor = palette.hairline,
                                focusedTextColor = palette.textPrimary,
                                unfocusedTextColor = palette.textPrimary
                            )
                        )
                        OutlinedTextField(
                            value = sbAnonKeyInput,
                            onValueChange = { sbAnonKeyInput = it },
                            label = { Text("Supabase Anon Key", fontSize = 11.sp) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = palette.azure,
                                unfocusedBorderColor = palette.hairline,
                                focusedTextColor = palette.textPrimary,
                                unfocusedTextColor = palette.textPrimary
                            )
                        )
                        OutlinedButton(
                            onClick = { onSaveSupabaseSettings(sbUrlInput, sbAnonKeyInput) },
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Save Supabase Endpoint", fontSize = 12.sp)
                        }
                    }

                    if (cfg.configured) {
                        if (cfg.authenticated) {
                            Surface(
                                shape = RoundedCornerShape(6.dp),
                                color = palette.elevated,
                                border = BorderStroke(1.dp, palette.liveGreen.copy(alpha = 0.5f))
                            ) {
                                Column(
                                    modifier = Modifier.padding(10.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Text(
                                        text = "Signed in as ${cfg.email.ifBlank { cfg.userId }}",
                                        color = palette.liveGreen,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Button(
                                            onClick = onPushSupabaseSync,
                                            enabled = !uiState.isSupabaseBusy,
                                            shape = RoundedCornerShape(6.dp),
                                            colors = ButtonDefaults.buttonColors(containerColor = palette.azure),
                                            modifier = Modifier.weight(1f)
                                        ) {
                                            Text("Push Cloud", fontSize = 12.sp)
                                        }
                                        OutlinedButton(
                                            onClick = onPullSupabaseSync,
                                            enabled = !uiState.isSupabaseBusy,
                                            shape = RoundedCornerShape(6.dp),
                                            modifier = Modifier.weight(1f)
                                        ) {
                                            Text("Pull Cloud", fontSize = 12.sp)
                                        }
                                    }
                                    TextButton(
                                        onClick = onSignOutSupabase,
                                        enabled = !uiState.isSupabaseBusy
                                    ) {
                                        Text("Sign Out", color = palette.errorRed, fontSize = 12.sp)
                                    }
                                }
                            }
                        } else {
                            OutlinedTextField(
                                value = sbEmailInput,
                                onValueChange = { sbEmailInput = it },
                                label = { Text("Email", fontSize = 11.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = palette.azure,
                                    unfocusedBorderColor = palette.hairline,
                                    focusedTextColor = palette.textPrimary,
                                    unfocusedTextColor = palette.textPrimary
                                )
                            )
                            OutlinedTextField(
                                value = sbPasswordInput,
                                onValueChange = { sbPasswordInput = it },
                                label = { Text("Password (for Email/Password login)", fontSize = 11.sp) },
                                visualTransformation = PasswordVisualTransformation(),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = palette.azure,
                                    unfocusedBorderColor = palette.hairline,
                                    focusedTextColor = palette.textPrimary,
                                    unfocusedTextColor = palette.textPrimary
                                )
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    onClick = { onSignInSupabase(sbEmailInput, sbPasswordInput) },
                                    enabled = !uiState.isSupabaseBusy,
                                    shape = RoundedCornerShape(6.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = palette.azure),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Sign In", fontSize = 12.sp)
                                }
                                OutlinedButton(
                                    onClick = { onSignUpSupabase(sbEmailInput, sbPasswordInput) },
                                    enabled = !uiState.isSupabaseBusy,
                                    shape = RoundedCornerShape(6.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text("Sign Up", fontSize = 12.sp)
                                }
                            }
                            OutlinedButton(
                                onClick = { onSendSupabaseMagicLink(sbEmailInput) },
                                enabled = !uiState.isSupabaseBusy,
                                shape = RoundedCornerShape(6.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("Send Magic Link (OTP)", fontSize = 12.sp)
                            }
                        }
                    }

                    if (uiState.isSupabaseBusy) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(14.dp),
                                color = palette.azure,
                                strokeWidth = 2.dp
                            )
                            Text("Contacting Supabase Cloud...", color = palette.textSecondary, fontSize = 11.sp)
                        }
                    }

                    if (!uiState.supabaseStatusMessage.isNullOrBlank()) {
                        Text(
                            text = uiState.supabaseStatusMessage,
                            color = palette.azure,
                            fontSize = 11.sp
                        )
                    }
                }
            }
        }

        // 5. JSON Vault Backup (Web-Compatible Schema v2)
        item {
            Surface(
                shape = RoundedCornerShape(8.dp),
                color = palette.surface,
                border = BorderStroke(1.dp, palette.hairline)
            ) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Local-First JSON Vault Backup",
                            color = palette.textPrimary,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        StudioBadge(label = "Schema v2", color = palette.azure)
                    }
                    Text(
                        text = "Export or restore watch history, timestamped notes, flashcards, roadmaps, block rules, and study queue in web-compatible .json format.",
                        color = palette.textSecondary,
                        fontSize = 11.sp
                    )

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = {
                                exportVaultLauncher.launch("devtube-vault-backup.json")
                            },
                            shape = RoundedCornerShape(6.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.azure),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Outlined.FileDownload, null, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Export Vault (.json)", fontSize = 11.sp)
                        }
                        OutlinedButton(
                            onClick = {
                                scope.launch {
                                    val jsonStr = onExportVaultJson()
                                    clipboard.setText(AnnotatedString(jsonStr))
                                    vaultStatusMessage = "Copied full Vault JSON to clipboard."
                                }
                            },
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Outlined.ContentCopy, null, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Copy JSON", fontSize = 11.sp)
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = {
                                importVaultLauncher.launch(arrayOf("application/json", "text/plain", "*/*"))
                            },
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Outlined.FileUpload, null, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Import Vault (.json)", fontSize = 11.sp)
                        }
                        OutlinedButton(
                            onClick = {
                                pasteVaultDraft = ""
                                showPasteVaultDialog = true
                            },
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Paste JSON", fontSize = 11.sp)
                        }
                    }

                    if (!vaultStatusMessage.isNullOrBlank()) {
                        Text(
                            text = vaultStatusMessage!!,
                            color = palette.liveGreen,
                            fontSize = 11.sp
                        )
                    }
                }
            }
        }

        // 6. Content Blocking Rules
        item {
            Surface(
                shape = RoundedCornerShape(8.dp),
                color = palette.surface,
                border = BorderStroke(1.dp, palette.hairline)
            ) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Shield,
                                contentDescription = null,
                                tint = palette.streakAmber,
                                modifier = Modifier.size(16.dp)
                            )
                            Text(
                                text = "Content Blocking Rules",
                                color = palette.textPrimary,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                        StudioBadge(label = "${blockRules.size} active", color = palette.streakAmber)
                    }

                    Text(
                        text = "Filter distractions out of Explore & Live Feeds by keyword, channel, or category.",
                        color = palette.textSecondary,
                        fontSize = 11.sp
                    )

                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(listOf("keyword", "channel", "category")) { typeOption ->
                            StudioPill(
                                label = typeOption.replaceFirstChar { it.uppercase() },
                                selected = blockRuleType == typeOption,
                                onClick = { blockRuleType = typeOption }
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        OutlinedTextField(
                            value = blockRuleValue,
                            onValueChange = { blockRuleValue = it },
                            placeholder = { Text("Enter $blockRuleType to block...", fontSize = 12.sp) },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = palette.azure,
                                unfocusedBorderColor = palette.hairline,
                                focusedTextColor = palette.textPrimary,
                                unfocusedTextColor = palette.textPrimary
                            )
                        )
                        Button(
                            onClick = {
                                if (blockRuleValue.isNotBlank()) {
                                    onAddBlockRule(blockRuleType, blockRuleValue)
                                    blockRuleValue = ""
                                }
                            },
                            shape = RoundedCornerShape(6.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = palette.azure)
                        ) {
                            Text("Add", fontSize = 12.sp)
                        }
                    }

                    if (blockRules.isEmpty()) {
                        Text(
                            text = "No active blocking rules.",
                            color = palette.textSecondary,
                            fontSize = 11.sp
                        )
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            blockRules.forEach { rule ->
                                Surface(
                                    shape = RoundedCornerShape(6.dp),
                                    color = palette.elevated,
                                    border = BorderStroke(1.dp, palette.hairline)
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 10.dp, vertical = 6.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            modifier = Modifier.weight(1f)
                                        ) {
                                            StudioBadge(
                                                label = rule.type.uppercase(),
                                                color = palette.streakAmber
                                            )
                                            Text(
                                                text = rule.value,
                                                color = palette.textPrimary,
                                                fontSize = 12.sp,
                                                fontFamily = FontFamily.Monospace,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                        IconButton(
                                            onClick = { onDeleteBlockRule(rule.id) },
                                            modifier = Modifier.size(28.dp)
                                        ) {
                                            Icon(
                                                imageVector = Icons.Outlined.DeleteOutline,
                                                contentDescription = "Delete rule",
                                                tint = palette.errorRed,
                                                modifier = Modifier.size(16.dp)
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // 7. Builder Social Profile
        item {
            Surface(
                shape = RoundedCornerShape(8.dp),
                color = palette.surface,
                border = BorderStroke(1.dp, palette.hairline)
            ) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = "Builder Identity (Community & Q&A)",
                        color = palette.textPrimary,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = profileName,
                            onValueChange = { profileName = it },
                            label = { Text("Display Name", fontSize = 11.sp) },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = palette.azure,
                                unfocusedBorderColor = palette.hairline,
                                focusedTextColor = palette.textPrimary,
                                unfocusedTextColor = palette.textPrimary
                            )
                        )
                        OutlinedTextField(
                            value = profileHandle,
                            onValueChange = { profileHandle = it },
                            label = { Text("Handle", fontSize = 11.sp) },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = palette.azure,
                                unfocusedBorderColor = palette.hairline,
                                focusedTextColor = palette.textPrimary,
                                unfocusedTextColor = palette.textPrimary
                            )
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = profileRole,
                            onValueChange = { profileRole = it },
                            label = { Text("Role", fontSize = 11.sp) },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = palette.azure,
                                unfocusedBorderColor = palette.hairline,
                                focusedTextColor = palette.textPrimary,
                                unfocusedTextColor = palette.textPrimary
                            )
                        )
                        OutlinedTextField(
                            value = profileCity,
                            onValueChange = { profileCity = it },
                            label = { Text("City / Country", fontSize = 11.sp) },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = palette.azure,
                                unfocusedBorderColor = palette.hairline,
                                focusedTextColor = palette.textPrimary,
                                unfocusedTextColor = palette.textPrimary
                            )
                        )
                    }
                    Button(
                        onClick = {
                            onSaveSocialProfile(
                                SocialProfileDto(
                                    handle = profileHandle,
                                    displayName = profileName,
                                    role = profileRole,
                                    cityOrCountry = profileCity
                                )
                            )
                        },
                        shape = RoundedCornerShape(6.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = palette.azure),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Save Builder Profile", fontSize = 12.sp)
                    }
                }
            }
        }

        item { Spacer(Modifier.height(64.dp)) }
    }

    if (showPasteVaultDialog) {
        AlertDialog(
            onDismissRequest = { showPasteVaultDialog = false },
            containerColor = palette.chrome,
            title = {
                Text(
                    text = "Import Vault JSON",
                    color = palette.textPrimary,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold
                )
            },
            text = {
                OutlinedTextField(
                    value = pasteVaultDraft,
                    onValueChange = { pasteVaultDraft = it },
                    placeholder = { Text("Paste DevTube schema v2 JSON...", fontSize = 11.sp) },
                    minLines = 5,
                    maxLines = 10,
                    modifier = Modifier.fillMaxWidth(),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = palette.azure,
                        unfocusedBorderColor = palette.hairline,
                        focusedTextColor = palette.textPrimary,
                        unfocusedTextColor = palette.textPrimary
                    )
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        if (pasteVaultDraft.isNotBlank()) {
                            onImportVaultJson(pasteVaultDraft)
                            vaultStatusMessage = "Imported pasted Vault JSON."
                        }
                        showPasteVaultDialog = false
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = palette.azure)
                ) {
                    Text("Import")
                }
            },
            dismissButton = {
                TextButton(onClick = { showPasteVaultDialog = false }) {
                    Text("Cancel", color = palette.textSecondary)
                }
            }
        )
    }
}
