package com.devtube.app.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json

object CatalogSeedLoader {
    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
    }

    @Volatile
    private var cachedSeed: CatalogSeedPayload? = null

    suspend fun loadAndSeedDatabase(
        context: Context,
        localStore: DevTubeLocalStore
    ): CatalogSeedPayload = withContext(Dispatchers.IO) {
        val seed = cachedSeed ?: run {
            val raw = context.assets.open("devtube_catalog_seed.json")
                .bufferedReader()
                .use { it.readText() }
            json.decodeFromString<CatalogSeedPayload>(raw).also { cachedSeed = it }
        }

        val db = localStore.db
        if (seed.videos.isNotEmpty()) {
            db.videoDao().insertMissing(seed.videos.map { it.toEntity(json, isCustom = false) })
        }
        if (seed.roadmaps.isNotEmpty()) {
            db.roadmapDao().insertMissing(seed.roadmaps.map { it.toEntity(json) })
        }
        if (seed.flashcards.isNotEmpty()) {
            db.flashcardDao().insertMissing(seed.flashcards.map { it.toEntity() })
        }
        seed
    }
}
