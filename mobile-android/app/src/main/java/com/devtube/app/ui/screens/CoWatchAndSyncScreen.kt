package com.devtube.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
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
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.devtube.app.MainUiState
import com.devtube.app.network.RealtimeConnectionState
import com.devtube.app.ui.theme.LocalStudioPalette
import kotlinx.coroutines.launch

@Composable
fun CoWatchAndSyncScreen(
    uiState: MainUiState,
    connectionState: RealtimeConnectionState,
    onCreateCoWatchRoom: () -> Unit,
    onJoinCoWatchRoom: (String) -> Unit,
    onLeaveCoWatchRoom: () -> Unit,
    onPushCloudSync: (String) -> Unit,
    onPullCloudSync: (String) -> Unit,
    onExportPortableToken: suspend () -> String,
    onImportPortableToken: (String) -> Unit,
    onUpdateLiveSiteUrl: (String) -> Unit,
    onToggleBackgroundAudio: () -> Unit,
    onToggleTheme: () -> Unit
) {
    val palette = LocalStudioPalette.current
    val clipboard = LocalClipboardManager.current
    val scope = rememberCoroutineScope()

    var roomIdInput by remember { mutableStateOf("") }
    var syncCodeInput by remember { mutableStateOf(uiState.syncCode) }
    var tokenInput by remember { mutableStateOf("") }
    var serverUrlInput by remember(uiState.liveSiteUrl) { mutableStateOf(uiState.liveSiteUrl) }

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

        // 2. Cross-Device Profile & Progress Sync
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
                        text = "Cross-Device Cloud & Token Sync",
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

        // 3. Real-Time SSE Endpoint & Native Controls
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

        item { Spacer(Modifier.height(64.dp)) }
    }
}
