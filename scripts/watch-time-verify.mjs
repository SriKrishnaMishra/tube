import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';

/**
 * Create an isolated browser-like global environment (localStorage + window + CustomEvent)
 * for testing real compiled TypeScript modules in Node.
 */
function createBrowserEnv() {
  const store = new Map();
  const listeners = new Map();
  const dispatchedEvents = [];

  const localStorageMock = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(String(key), String(value));
    },
    removeItem(key) {
      store.delete(String(key));
    },
    clear() {
      store.clear();
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    get length() {
      return store.size;
    },
  };

  class CustomEventMock {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail ?? null;
    }
  }

  const windowMock = {
    localStorage: localStorageMock,
    location: { origin: 'https://devtube.local', href: 'https://devtube.local/' },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(evt) {
      dispatchedEvents.push(evt);
      const set = listeners.get(evt.type);
      if (set) {
        for (const fn of set) fn(evt);
      }
      return true;
    },
  };

  globalThis.window = windowMock;
  globalThis.localStorage = localStorageMock;
  globalThis.CustomEvent = CustomEventMock;

  return { store, dispatchedEvents, windowMock, localStorageMock };
}

/**
 * Bundle real TypeScript modules with esbuild so every test exercises actual app code.
 */
async function loadAppModules() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devtube-watch-verify-'));
  const entryPath = path.join(tmpDir, 'entry.ts');
  const outPath = path.join(tmpDir, 'bundle.mjs');

  const entrySource = `
    export * from ${JSON.stringify(path.resolve('src/utils/watchHistory.ts'))};
    export * from ${JSON.stringify(path.resolve('src/utils/habitTracker.ts'))};
    export * from ${JSON.stringify(path.resolve('src/utils/studyQueue.ts'))};
    export * from ${JSON.stringify(path.resolve('src/services/recommendations/ranker.ts'))};
  `;
  fs.writeFileSync(entryPath, entrySource, 'utf8');

  await esbuild.build({
    entryPoints: [entryPath],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    outfile: outPath,
    logLevel: 'silent',
  });

  const mod = await import(`${pathToFileURL(outPath).href}?t=${Date.now()}`);
  return { mod, cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }) };
}

/**
 * Temporarily override Date / Date.now so streak rollover & pruning can be tested deterministically.
 */
function withFakeClock(initialIso, fn) {
  const RealDate = globalThis.Date;
  let currentMs = new RealDate(initialIso).getTime();

  class FakeDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        super(currentMs);
      } else {
        super(...args);
      }
    }
    static now() {
      return currentMs;
    }
  }

  globalThis.Date = FakeDate;
  const setClock = (isoOrMs) => {
    currentMs = typeof isoOrMs === 'number' ? isoOrMs : new RealDate(isoOrMs).getTime();
  };
  const advanceMs = (ms) => {
    currentMs += ms;
  };

  return Promise.resolve()
    .then(() => fn({ setClock, advanceMs, now: () => currentMs }))
    .finally(() => {
      globalThis.Date = RealDate;
    });
}

test('Source bundling: VideoPlayerModal, DailyHabitStrip, and Dashboard compile cleanly with esbuild', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devtube-ui-bundle-'));
  try {
    const res = await esbuild.build({
      entryPoints: [
        path.resolve('src/components/VideoPlayerModal.tsx'),
        path.resolve('src/components/DailyHabitStrip.tsx'),
        path.resolve('src/components/Dashboard.tsx'),
      ],
      bundle: true,
      format: 'esm',
      platform: 'browser',
      outdir: tmpDir,
      jsx: 'automatic',
      logLevel: 'silent',
    });
    assert.equal(res.errors.length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Watch-time & end-of-video invariants in VideoPlayerModal.tsx', () => {
  const modalSrc = fs.readFileSync(path.resolve('src/components/VideoPlayerModal.tsx'), 'utf8');

  // 1. Watch-time 1s ticker and 6s auto-save effects must NOT depend on currentTime
  const tickerMatch = modalSrc.match(
    /\/\/ Fallback 1-second playback ticker[\s\S]*?const ticker = setInterval\([\s\S]*?\}, \[([^\]]*)\]\);/
  );
  assert.ok(tickerMatch, 'Fallback 1-second playback ticker effect must exist');
  assert.equal(tickerMatch[1].trim(), 'activeRecord?.videoId');

  const autoSaveMatch = modalSrc.match(
    /\/\/ Periodic watch progress auto-save[\s\S]*?const interval = setInterval\([\s\S]*?\}, \[([^\]]*)\]\);/
  );
  assert.ok(autoSaveMatch, 'Periodic 6s auto-save effect must exist');
  assert.equal(autoSaveMatch[1].trim(), 'activeRecord?.videoId');

  // 2. Fallback ticker advances currentTime when infoDelivery has not fired for >= 1500ms
  assert.match(modalSrc, /if \(now - lastInfoDeliveryAtRef\.current >= 1500\)/);
  assert.match(modalSrc, /watchedSecondsBufferRef\.current \+= dt;/);

  // 3. hasVerifiedDurationRef excludes 600s default placeholder and guards time-based completion
  assert.match(
    modalSrc,
    /const hasVerified =\s*\(recordDur > 0 && recordDur !== 600\) \|\| \(progressDur > 0 && progressDur !== 600\);/
  );
  assert.match(
    modalSrc,
    /if \(\s*hasVerifiedDurationRef\.current &&\s*currentTime > 10 &&\s*duration > 0 &&\s*currentTime >= duration - 2/
  );

  // 4. st === 1 clears isEnded and autoPlayCountdown on in-iframe replay, and guards tail heartbeats
  assert.match(modalSrc, /const isTailHeartbeatAfterPreEnd =/);
  assert.match(modalSrc, /isEndedRef\.current = false;[\s\S]*?setIsEnded\(false\);[\s\S]*?setAutoPlayCountdown\(null\);/);

  // 5. Next Up toggle keeps isEndedRef in sync with isEnded
  assert.match(modalSrc, /isEndedRef\.current = next;\s*return next;/);

  // 6. switchPlayerMode preserves currentTime via resumeTime and resets handshake refs
  assert.match(
    modalSrc,
    /const switchPlayerMode = useCallback\([\s\S]*?const savedSec = Math\.max\(0, Math\.floor\(currentTimeRef\.current\)\);\s*setResumeTime\(savedSec\);/
  );
  assert.match(modalSrc, /const startParam = resumeTime > 0 \? `&start=\$\{resumeTime\}` : '';/);
  assert.match(modalSrc, /const proxyStartParam = resumeTime > 0 \? `&t=\$\{resumeTime\}` : '';/);

  // 7. autoPlayCountdown advances to nextUpCandidate (Study Queue prioritized over relatedVideos[0])
  assert.match(modalSrc, /const nextUpCandidate = nextQueuedVideo \|\| relatedVideos\[0\] \|\| null;/);
  assert.match(modalSrc, /if \(autoPlayCountdown <= 0\) \{\s*handlePlayRelated\(nextUpCandidate\);/);
});

test('watchHistory + habitTracker + studyQueue + ranker: 6s, 60s, 90%, completion, next-up & streak rollover', async () => {
  const env = createBrowserEnv();
  const { mod, cleanup } = await loadAppModules();

  try {
    await withFakeClock('2026-12-15T10:00:00.000Z', async ({ setClock }) => {
      env.store.clear();
      env.dispatchedEvents.length = 0;

      const vid1 = {
        id: 'vid-1',
        videoId: 'VMj-3S1tku0',
        title: 'Building micrograd from scratch',
        channel: 'Andrej Karpathy',
        domain: 'AI & Machine Learning',
        category: 'Deep Learning',
        subcategoryId: 2,
        duration: 600,
        timestamp: Date.now(),
        source: 'home',
      };
      const vid2 = {
        id: 'vid-2',
        videoId: 'kCc8FmEb1nY',
        title: "Let's build GPT: from scratch, in code, spelled out.",
        channel: 'Andrej Karpathy',
        domain: 'AI & Machine Learning',
        category: 'Generative AI & LLMs',
        subcategoryId: 5,
        duration: 7200,
        timestamp: Date.now() - 1000,
        source: 'home',
      };
      const vid3 = {
        id: 'vid-3',
        videoId: 'zjkBMFhNj_g',
        title: 'Intro to Large Language Models',
        channel: 'Andrej Karpathy',
        domain: 'AI & Machine Learning',
        category: 'Generative AI & LLMs',
        subcategoryId: 5,
        duration: 3600,
        timestamp: Date.now() - 2000,
        source: 'home',
      };

      // --- Step A: Watching 6 seconds ---
      mod.saveWatchProgress({
        videoId: vid1.videoId,
        title: vid1.title,
        channel: vid1.channel,
        category: vid1.category,
        domain: vid1.domain,
        duration: 100,
        currentTime: 6,
      });
      const habitAfter6s = mod.recordWatchActivity(6);

      const prog6s = mod.getWatchProgress(vid1.videoId);
      assert.ok(prog6s);
      assert.equal(prog6s.currentTime, 6);
      assert.equal(prog6s.progressPercent, 6);
      assert.equal(prog6s.completed, false);

      const today1 = mod.getLocalDateKey();
      assert.equal(habitAfter6s.todaySeconds, 6);
      assert.equal(habitAfter6s.totalMinutesWatched, 0.1);
      assert.equal(habitAfter6s.currentStreak, 1);
      assert.equal(habitAfter6s.bestStreak, 1);
      assert.equal(habitAfter6s.dailyHistory[today1], 6);

      assert.ok(
        env.dispatchedEvents.some((e) => e.type === 'devtube-watch-history-updated'),
        'saveWatchProgress must dispatch devtube-watch-history-updated'
      );
      assert.ok(
        env.dispatchedEvents.some((e) => e.type === mod.HABIT_UPDATED_EVENT),
        'recordWatchActivity must dispatch devtube-habit-updated'
      );

      // --- Step B: Watching 60 seconds total (9 more 6s ticks = +54s) ---
      for (let i = 0; i < 9; i++) {
        mod.recordWatchActivity(6);
      }
      const habitAfter60s = mod.getDailyHabitState();
      assert.equal(habitAfter60s.todaySeconds, 60);
      assert.equal(habitAfter60s.totalMinutesWatched, 1);
      assert.equal(habitAfter60s.currentStreak, 1);
      assert.equal(habitAfter60s.dailyHistory[today1], 60);

      // DailyHabitStrip / Dashboard display parity
      assert.equal(Math.floor(habitAfter60s.todaySeconds / 60), 1);
      const weekly = mod.getWeeklyHabitDays(habitAfter60s);
      assert.equal(weekly.length, 7);
      const todaySummary = weekly.find((d) => d.isToday);
      assert.ok(todaySummary);
      assert.equal(todaySummary.minutes, 1);
      assert.equal(todaySummary.metGoal, false);

      // --- Step C: Reaching 89% vs 90% completion threshold ---
      mod.saveWatchProgress({
        videoId: vid1.videoId,
        title: vid1.title,
        channel: vid1.channel,
        category: vid1.category,
        domain: vid1.domain,
        duration: 100,
        currentTime: 89,
      });
      assert.equal(mod.getWatchProgress(vid1.videoId).progressPercent, 89);
      assert.equal(mod.getWatchProgress(vid1.videoId).completed, false);

      mod.saveWatchProgress({
        videoId: vid1.videoId,
        title: vid1.title,
        channel: vid1.channel,
        category: vid1.category,
        domain: vid1.domain,
        duration: 100,
        currentTime: 90,
      });
      assert.equal(mod.getWatchProgress(vid1.videoId).progressPercent, 90);
      assert.equal(mod.getWatchProgress(vid1.videoId).completed, true);

      // --- Step D: Completing video (st === 0 saves duration/duration -> 100%) ---
      mod.saveWatchProgress({
        videoId: vid1.videoId,
        title: vid1.title,
        channel: vid1.channel,
        category: vid1.category,
        domain: vid1.domain,
        duration: 100,
        currentTime: 100,
      });
      const completedProg = mod.getWatchProgress(vid1.videoId);
      assert.equal(completedProg.progressPercent, 100);
      assert.equal(completedProg.completed, true);

      // Backfilling real longer duration recomputes progressPercent and completed
      const patched = mod.patchWatchHistoryDurations({ [vid1.videoId]: 500 });
      assert.equal(patched, true);
      const patchedProg = mod.getWatchProgress(vid1.videoId);
      assert.equal(patchedProg.duration, 500);
      assert.equal(patchedProg.progressPercent, 20);
      assert.equal(patchedProg.completed, false);

      // --- Step E: Switching to next video (Study Queue prioritized, then relatedVideos[0]) ---
      mod.setStudyQueue([vid1, vid2], 0, { type: 'custom', title: 'Karpathy Neural Nets' });
      const qState = mod.getStudyQueue();
      assert.equal(qState.items.length, 2);
      assert.equal(qState.currentIndex, 0);

      const getNextUp = (anchorRec, candidates) => {
        const sq = mod.getStudyQueue();
        let nextQueued = null;
        if (sq.items.length > 0) {
          const idx = sq.items.findIndex((it) => it.videoId === anchorRec.videoId);
          if (idx !== -1) {
            nextQueued = idx + 1 < sq.items.length ? sq.items[idx + 1] : null;
          } else {
            nextQueued = sq.items[0] || null;
          }
        }
        const related = mod.rankVideoToVideoRecommendations({
          anchor: anchorRec,
          candidates,
          strictTechOnly: true,
          limit: 10,
        });
        assert.ok(!related.some((r) => r.videoId === anchorRec.videoId), 'anchor must be excluded from related');
        return { nextQueued, related, nextUp: nextQueued || related[0] || null };
      };

      const step1Next = getNextUp(vid1, [vid1, vid2, vid3]);
      assert.equal(step1Next.nextUp?.videoId, vid2.videoId, 'Study Queue next item must win over general related');

      // Advance active video to vid2 (end of queue -> falls back to relatedVideos[0] = vid3)
      mod.setStudyQueueActiveVideo(vid2.videoId);
      assert.equal(mod.getStudyQueue().currentIndex, 1);
      const step2Next = getNextUp(vid2, [vid1, vid2, vid3]);
      assert.equal(step2Next.nextQueued, null);
      assert.ok(step2Next.nextUp && step2Next.nextUp.videoId !== vid2.videoId);

      // --- Step F: Daily streak rollover (Day 2 contiguous, then Day 4 gap) ---
      setClock('2026-12-16T10:00:00.000Z');
      const day2BeforeWatch = mod.getDailyHabitState();
      const today2 = mod.getLocalDateKey();
      assert.equal(day2BeforeWatch.todayDate, today2);
      assert.equal(day2BeforeWatch.todaySeconds, 0, 'New day must reset todaySeconds to 0');
      assert.equal(day2BeforeWatch.currentStreak, 1, 'Contiguous yesterday activity preserves streak');
      assert.equal(day2BeforeWatch.dailyHistory[today1], 60, 'Yesterday history must remain intact');

      const day2AfterWatch = mod.recordWatchActivity(12);
      assert.equal(day2AfterWatch.todaySeconds, 12);
      assert.equal(day2AfterWatch.currentStreak, 2, 'First watch on contiguous day increments streak');
      assert.equal(day2AfterWatch.bestStreak, 2);
      assert.equal(day2AfterWatch.totalSecondsWatched, 72);
      assert.equal(day2AfterWatch.totalMinutesWatched, 1.2);
      assert.equal(day2AfterWatch.dailyHistory[today2], 12);
      assert.equal(day2AfterWatch.dailyHistory[today1], 60);

      // Skip 2026-12-17 and jump to 2026-12-18 -> streak broken
      setClock('2026-12-18T10:00:00.000Z');
      const day4BeforeWatch = mod.getDailyHabitState();
      assert.equal(day4BeforeWatch.todaySeconds, 0);
      assert.equal(day4BeforeWatch.currentStreak, 0, 'Missing a full day resets currentStreak to 0');
      assert.equal(day4BeforeWatch.bestStreak, 2, 'bestStreak must be preserved');

      const day4AfterWatch = mod.recordWatchActivity(6);
      assert.equal(day4AfterWatch.currentStreak, 1);
      assert.equal(day4AfterWatch.bestStreak, 2);
      assert.equal(day4AfterWatch.totalSecondsWatched, 78);

      // Jump 20 days forward -> verify >14d dailyHistory entries are pruned
      setClock('2027-01-10T10:00:00.000Z');
      const prunedHabit = mod.getDailyHabitState();
      assert.equal(Object.keys(prunedHabit.dailyHistory).length, 0);
    });
  } finally {
    cleanup();
  }
});

test('Simulated VideoPlayerModal runtime: ticker invariance, proxy fallback, 600s guard, replay st===1, mode resumeTime & autoPlayCountdown', async () => {
  const env = createBrowserEnv();
  const { mod, cleanup } = await loadAppModules();

  try {
    await withFakeClock('2026-12-17T12:00:00.000Z', async ({ advanceMs, now }) => {
      env.store.clear();

      // Lightweight faithful runtime model of VideoPlayerModal's watch-time & post-video engine
      function createPlayerRuntime(initialRecord, allCandidates = []) {
        let activeRecord = initialRecord;
        let playerMode = 'standard-yt';
        let currentTime = 0;
        let resumeTime = 0;
        let duration = 600;
        let hasVerifiedDuration = false;
        let isEnded = false;
        let isPlaying = true;
        let embedErrorCode = null;
        let prevPlayerState = null;
        let lastInfoDeliveryAt = 0;
        let watchedSecondsBuffer = 0;
        let lastActiveTickAt = null;
        let autoPlayCountdown = null;
        let iframeKey = 1;
        let tickerMounts = 0;
        let autoSaveMounts = 0;
        let autoSaveCounterMs = 0;

        const initRecord = (rec) => {
          activeRecord = rec;
          const progress = mod.getWatchProgress(rec.videoId);
          if (typeof rec.startTime === 'number' && rec.startTime >= 0) {
            resumeTime = Math.floor(rec.startTime);
            currentTime = resumeTime;
          } else if (progress && progress.currentTime > 8 && !progress.completed) {
            resumeTime = Math.floor(progress.currentTime);
            currentTime = resumeTime;
          } else {
            resumeTime = 0;
            currentTime = 0;
          }
          isEnded = false;
          isPlaying = true;
          prevPlayerState = null;
          embedErrorCode = null;
          autoPlayCountdown = null;
          lastInfoDeliveryAt = 0;
          watchedSecondsBuffer = 0;
          lastActiveTickAt = null;
          autoSaveCounterMs = 0;

          const recordDur =
            typeof rec.duration === 'number' && Number.isFinite(rec.duration) && rec.duration > 0
              ? Math.floor(rec.duration)
              : 0;
          const progressDur =
            progress && typeof progress.duration === 'number' && Number.isFinite(progress.duration) && progress.duration > 0
              ? Math.floor(progress.duration)
              : 0;
          hasVerifiedDuration =
            (recordDur > 0 && recordDur !== 600) || (progressDur > 0 && progressDur !== 600);
          duration =
            recordDur > 0 && recordDur !== 600
              ? recordDur
              : progressDur > 0 && progressDur !== 600
              ? progressDur
              : recordDur || progressDur || 600;
          iframeKey += 1;
          tickerMounts += 1;
          autoSaveMounts += 1;
        };

        const getNextUpCandidate = () => {
          if (!activeRecord) return null;
          const sq = mod.getStudyQueue();
          let nextQueued = null;
          if (sq.items.length > 0) {
            const idx = sq.items.findIndex((it) => it.videoId === activeRecord.videoId);
            if (idx !== -1) nextQueued = idx + 1 < sq.items.length ? sq.items[idx + 1] : null;
            else nextQueued = sq.items[0] || null;
          }
          const related = mod.rankVideoToVideoRecommendations({
            anchor: activeRecord,
            candidates: allCandidates,
            strictTechOnly: true,
            limit: 20,
          });
          return nextQueued || related[0] || null;
        };

        const checkTimeBasedCompletion = () => {
          if (
            hasVerifiedDuration &&
            currentTime > 10 &&
            duration > 0 &&
            currentTime >= duration - 2 &&
            isPlaying &&
            !isEnded
          ) {
            isEnded = true;
            isPlaying = false;
            autoPlayCountdown = getNextUpCandidate() ? 6 : null;
            mod.saveWatchProgress({
              videoId: activeRecord.videoId,
              title: activeRecord.title,
              channel: activeRecord.channel,
              category: activeRecord.category,
              domain: activeRecord.domain,
              duration,
              currentTime: duration,
            });
            const pending = Math.floor(watchedSecondsBuffer);
            if (pending >= 1) {
              watchedSecondsBuffer = 0;
              mod.recordWatchActivity(pending);
            }
          }
        };

        const handlePlayerStateTransition = (st, reportedTime) => {
          if (st === -1 && prevPlayerState === null) {
            isPlaying = false;
          } else if (st === 0) {
            isEnded = true;
            isPlaying = false;
            autoPlayCountdown = getNextUpCandidate() ? 6 : null;
            const totalDuration = duration > 0 ? duration : 600;
            currentTime = totalDuration;
            mod.saveWatchProgress({
              videoId: activeRecord.videoId,
              title: activeRecord.title,
              channel: activeRecord.channel,
              category: activeRecord.category,
              domain: activeRecord.domain,
              duration: totalDuration,
              currentTime: totalDuration,
            });
            const pending = Math.floor(watchedSecondsBuffer);
            if (pending >= 1) {
              watchedSecondsBuffer = 0;
              mod.recordWatchActivity(pending);
            }
          } else if (st === 1) {
            const isTailHeartbeatAfterPreEnd =
              isEnded &&
              prevPlayerState === 1 &&
              (reportedTime === undefined ||
                (hasVerifiedDuration && reportedTime >= Math.max(0, duration - 2)));
            if (isTailHeartbeatAfterPreEnd) return;
            const wasEnded = prevPlayerState === 0 || isEnded;
            isPlaying = true;
            isEnded = false;
            embedErrorCode = null;
            autoPlayCountdown = null;
            const atTail =
              reportedTime === undefined ||
              !hasVerifiedDuration ||
              reportedTime >= Math.max(0, duration - 2);
            if (wasEnded && atTail) {
              currentTime = 0;
            }
          } else if (st === 2) {
            isPlaying = false;
          }
          prevPlayerState = st;
        };

        const postMessage = (payload) => {
          if (payload.event === 'infoDelivery' && payload.info) {
            let reportedTime;
            if (typeof payload.info.currentTime === 'number' && Number.isFinite(payload.info.currentTime)) {
              lastInfoDeliveryAt = now();
              reportedTime = Math.max(0, Math.floor(payload.info.currentTime));
              currentTime = reportedTime;
            }
            if (
              typeof payload.info.duration === 'number' &&
              Number.isFinite(payload.info.duration) &&
              payload.info.duration > 0
            ) {
              hasVerifiedDuration = true;
              duration = Math.floor(payload.info.duration);
            }
            if (typeof payload.info.playerState === 'number') {
              handlePlayerStateTransition(payload.info.playerState, reportedTime);
            }
            checkTimeBasedCompletion();
          } else if (payload.event === 'onStateChange') {
            handlePlayerStateTransition(Number(payload.info ?? payload.data));
          }
        };

        const stepOneSecond = () => {
          advanceMs(1000);
          // 1s ticker (no dependency on currentTime -> tickerMounts stays 1 per videoId)
          if (!isPlaying || isEnded || embedErrorCode !== null) {
            lastActiveTickAt = null;
          } else {
            const curNow = now();
            const dt =
              lastActiveTickAt === null
                ? 1
                : Math.max(1, Math.min(5, Math.round((curNow - lastActiveTickAt) / 1000)));
            lastActiveTickAt = curNow;
            watchedSecondsBuffer += dt;
            if (curNow - lastInfoDeliveryAt >= 1500) {
              const verifiedDur = hasVerifiedDuration && duration > 0 ? duration : 0;
              currentTime =
                verifiedDur > 0 ? Math.min(verifiedDur, currentTime + dt) : currentTime + dt;
            }
          }
          checkTimeBasedCompletion();

          // 6s auto-save interval (independent of currentTime ticks)
          autoSaveCounterMs += 1000;
          if (autoSaveCounterMs >= 6000) {
            autoSaveCounterMs = 0;
            if (currentTime > 0 && isPlaying && !isEnded && embedErrorCode === null) {
              mod.saveWatchProgress({
                videoId: activeRecord.videoId,
                title: activeRecord.title,
                channel: activeRecord.channel,
                category: activeRecord.category,
                domain: activeRecord.domain,
                duration,
                currentTime,
              });
              const elapsed = Math.floor(watchedSecondsBuffer);
              if (elapsed >= 1) {
                watchedSecondsBuffer = 0;
                mod.recordWatchActivity(elapsed);
              }
            }
          }

          // autoPlayCountdown tick
          if (isEnded && autoPlayCountdown !== null) {
            const candidate = getNextUpCandidate();
            if (!candidate) {
              autoPlayCountdown = null;
            } else if (autoPlayCountdown <= 0) {
              initRecord(candidate);
            } else {
              autoPlayCountdown -= 1;
              if (autoPlayCountdown <= 0) {
                initRecord(candidate);
              }
            }
          }
        };

        const switchPlayerMode = (nextMode) => {
          if (nextMode === playerMode) return;
          resumeTime = Math.max(0, Math.floor(currentTime));
          lastInfoDeliveryAt = 0;
          prevPlayerState = null;
          embedErrorCode = null;
          isEnded = false;
          autoPlayCountdown = null;
          isPlaying = true;
          playerMode = nextMode;
          iframeKey += 1;
        };

        const getEmbedUrl = () => {
          const startParam = resumeTime > 0 ? `&start=${resumeTime}` : '';
          const pipedStartParam = resumeTime > 0 ? `?t=${resumeTime}` : '';
          if (playerMode === 'standard-yt') {
            return `https://www.youtube.com/embed/${activeRecord.videoId}?autoplay=1&enablejsapi=1${startParam}`;
          }
          if (playerMode === 'clean-yt') {
            return `https://www.youtube-nocookie.com/embed/${activeRecord.videoId}?autoplay=1&enablejsapi=1${startParam}`;
          }
          return `https://piped.video/embed/${activeRecord.videoId}${pipedStartParam}`;
        };

        initRecord(initialRecord);

        return {
          stepOneSecond,
          postMessage,
          switchPlayerMode,
          getEmbedUrl,
          state: () => ({
            videoId: activeRecord.videoId,
            playerMode,
            currentTime,
            resumeTime,
            duration,
            hasVerifiedDuration,
            isEnded,
            isPlaying,
            autoPlayCountdown,
            iframeKey,
            tickerMounts,
            autoSaveMounts,
          }),
        };
      }

      const customUnknownDurVideo = {
        id: 'custom-unverified',
        videoId: 'abc12345678',
        title: 'Kubernetes Operators Deep Dive',
        channel: 'TechWorld with Nana',
        domain: 'Cloud & DevOps',
        category: 'Kubernetes',
        subcategoryId: 25,
        duration: 600, // unverified placeholder
        timestamp: now(),
        source: 'search',
      };
      const nextQueueVideo = {
        id: 'next-q-1',
        videoId: 'nextQ123456',
        title: 'Helm Charts Production Guide',
        channel: 'TechWorld with Nana',
        domain: 'Cloud & DevOps',
        category: 'Kubernetes',
        subcategoryId: 25,
        duration: 300,
        timestamp: now() - 1000,
        source: 'home',
      };
      const relatedFallbackVideo = {
        id: 'rel-1',
        videoId: 'rel12345678',
        title: 'Terraform & Kubernetes GitOps',
        channel: 'TechWorld with Nana',
        domain: 'Cloud & DevOps',
        category: 'Terraform IaC',
        subcategoryId: 27,
        duration: 420,
        timestamp: now() - 2000,
        source: 'home',
      };

      mod.setStudyQueue([customUnknownDurVideo, nextQueueVideo], 0, {
        type: 'custom',
        title: 'K8s Track',
      });

      const player = createPlayerRuntime(customUnknownDurVideo, [
        customUnknownDurVideo,
        relatedFallbackVideo,
      ]);

      // 1. Switch to Proxy mode (no infoDelivery): ticker advances without interval reset
      player.switchPlayerMode('adfree');
      assert.equal(player.state().hasVerifiedDuration, false);
      for (let s = 0; s < 6; s++) {
        player.stepOneSecond();
      }
      assert.equal(player.state().currentTime, 6);
      assert.equal(player.state().tickerMounts, 1, '1s ticker must NOT reset on currentTime ticks');
      assert.equal(player.state().autoSaveMounts, 1, '6s auto-save must NOT reset on currentTime ticks');
      assert.equal(mod.getWatchProgress(customUnknownDurVideo.videoId).currentTime, 6);
      assert.equal(mod.getDailyHabitState().todaySeconds, 6);

      // 2. Advance past 600s when duration is unverified -> MUST NOT prematurely trigger isEnded
      for (let s = 6; s < 615; s++) {
        player.stepOneSecond();
      }
      assert.equal(player.state().currentTime, 615);
      assert.equal(player.state().isEnded, false, 'hasVerifiedDurationRef prevents premature isEnded at 600s');

      // 3. Switch playerMode at 615s -> preserves currentTime via resumeTime in embed URL
      player.switchPlayerMode('clean-yt');
      assert.equal(player.state().resumeTime, 615);
      assert.match(player.getEmbedUrl(), /youtube-nocookie\.com\/embed\/abc12345678.*&start=615/);
      player.switchPlayerMode('adfree');
      assert.equal(player.state().resumeTime, 615);
      assert.match(player.getEmbedUrl(), /piped\.video\/embed\/abc12345678\?t=615/);

      // 4. infoDelivery sets verified duration (700s), reach 698s -> triggers time-based completion
      player.postMessage({
        event: 'infoDelivery',
        info: { duration: 700, currentTime: 698, playerState: 1 },
      });
      assert.equal(player.state().hasVerifiedDuration, true);
      assert.equal(player.state().isEnded, true);
      assert.equal(player.state().autoPlayCountdown, 6);
      assert.equal(mod.getWatchProgress(customUnknownDurVideo.videoId).completed, true);

      // 5. Tail infoDelivery heartbeat (playerState: 1, currentTime: 699) must NOT clobber isEnded
      player.postMessage({
        event: 'infoDelivery',
        info: { currentTime: 699, playerState: 1 },
      });
      assert.equal(player.state().isEnded, true);
      assert.equal(player.state().autoPlayCountdown, 6);

      // 6. YouTube st === 0 followed by in-iframe replay st === 1 clears isEnded & autoPlayCountdown
      player.postMessage({ event: 'onStateChange', info: 0 });
      assert.equal(player.state().isEnded, true);
      assert.equal(player.state().autoPlayCountdown, 6);

      player.postMessage({ event: 'onStateChange', info: 1 });
      assert.equal(player.state().isEnded, false, 'st === 1 replay clears isEnded');
      assert.equal(player.state().autoPlayCountdown, null, 'st === 1 replay clears autoPlayCountdown');
      assert.equal(player.state().currentTime, 0, 'st === 1 replay resets currentTime to 0');

      // 7. End video again and let autoPlayCountdown advance cleanly to Study Queue next video
      player.postMessage({ event: 'onStateChange', info: 0 });
      assert.equal(player.state().isEnded, true);
      assert.equal(player.state().autoPlayCountdown, 6);
      for (let i = 0; i < 6; i++) {
        player.stepOneSecond();
      }
      assert.equal(player.state().videoId, nextQueueVideo.videoId, 'Countdown advances to Study Queue next video');
      assert.equal(player.state().isEnded, false);
      assert.equal(player.state().autoPlayCountdown, null);

      // 8. End Study Queue's last video -> falls back cleanly to relatedVideos[0]
      mod.setStudyQueueActiveVideo(nextQueueVideo.videoId);
      player.postMessage({ event: 'onStateChange', info: 0 });
      assert.equal(player.state().isEnded, true);
      assert.equal(player.state().autoPlayCountdown, 6);
      for (let i = 0; i < 6; i++) {
        player.stepOneSecond();
      }
      assert.equal(
        player.state().videoId,
        relatedFallbackVideo.videoId,
        'Countdown falls back to relatedVideos[0] after queue ends'
      );
    });
  } finally {
    cleanup();
  }
});
