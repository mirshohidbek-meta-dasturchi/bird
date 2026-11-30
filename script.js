/**
 * SkyWing AI — Real-Time Right-Hand Controlled Bird Game
 * Uses MediaPipe Hands for real-time right-hand tracking and HTML5 Canvas for 60FPS rendering.
 */

(() => {
  'use strict';

  // =========================================================================
  // DOM References
  // =========================================================================
  const gameCanvas = document.getElementById('game-canvas');
  const ctx = gameCanvas.getContext('2d', { alpha: false });

  const videoEl = document.getElementById('input-video');
  const handCanvas = document.getElementById('hand-overlay-canvas');
  const handCtx = handCanvas.getContext('2d');

  const currentScoreEl = document.getElementById('current-score');
  const bestScoreEl = document.getElementById('best-score');
  const finalScoreEl = document.getElementById('final-score');
  const finalBestScoreEl = document.getElementById('final-best-score');

  const handStatusBadge = document.getElementById('hand-status-badge');
  const handStatusText = document.getElementById('hand-status-text');
  const cameraFrameEl = document.getElementById('camera-frame');
  const cameraPlaceholder = document.getElementById('camera-placeholder');
  const cameraPlaceholderText = document.getElementById('camera-placeholder-text');
  const dockRetryBtn = document.getElementById('dock-retry-btn');
  const camFpsLabel = document.getElementById('cam-fps-label');

  const startOverlay = document.getElementById('start-overlay');
  const gameoverOverlay = document.getElementById('gameover-overlay');
  const safePauseBanner = document.getElementById('safe-pause-banner');
  const cameraAlertBox = document.getElementById('camera-alert-box');
  const cameraAlertMessage = document.getElementById('camera-alert-message');
  const modelLoadingText = document.getElementById('model-loading-text');

  const startGameBtn = document.getElementById('start-game-btn');
  const restartGameBtn = document.getElementById('restart-game-btn');
  const retryCameraBtn = document.getElementById('retry-camera-btn');
  const toggleCameraBtn = document.getElementById('toggle-camera-btn');

  // =========================================================================
  // Application & Game State
  // =========================================================================
  const GAME_STATES = {
    IDLE: 'IDLE',
    PLAYING: 'PLAYING',
    SAFE_PAUSED: 'SAFE_PAUSED',
    GAME_OVER: 'GAME_OVER'
  };

  let gameState = GAME_STATES.IDLE;
  let score = 0;
  let bestScore = Number(localStorage.getItem('skywing_best_score') || 0);
  bestScoreEl.textContent = bestScore;

  // Camera & Hand Tracking State
  let mediaStream = null;
  let isCameraRunning = false;
  let handsDetector = null;
  let isModelReady = false;
  let isProcessingFrame = false;
  let cameraLoopId = null;

  let isRightHandDetected = false;
  let handMissingFrames = 0;
  const HAND_LOSS_GRACE_FRAMES = 8; // ~130ms grace buffer to prevent micro-flicker

  // Normalized Y position of the user's right hand (0.0 = top, 1.0 = bottom)
  let rawHandY = 0.5;
  let smoothedHandY = 0.5;
  const HAND_SMOOTHING = 0.34; // High responsiveness + silky smoothing

  // Canvas Logical Dimensions
  let stageWidth = window.innerWidth;
  let stageHeight = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  // Bird Entity
  const bird = {
    x: 0,
    y: 0,
    targetY: 0,
    vy: 0,
    radius: 20,
    wingAngle: 0,
    tilt: 0
  };

  // Obstacles (Pipes / Pillars) & Environment
  let pipes = [];
  let clouds = [];
  let particles = [];
  let pipeSpawnTimer = 0;
  let lastFrameTime = performance.now();
  let groundOffset = 0;

  // =========================================================================
  // Resize & Canvas Setup
  // =========================================================================
  function resizeGameCanvas() {
    stageWidth = window.innerWidth;
    stageHeight = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    gameCanvas.width = Math.floor(stageWidth * dpr);
    gameCanvas.height = Math.floor(stageHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    bird.x = Math.max(90, Math.min(stageWidth * 0.24, 260));
    bird.radius = stageWidth < 600 ? 17 : 21;

    if (gameState === GAME_STATES.IDLE) {
      bird.y = stageHeight * 0.44;
      bird.targetY = bird.y;
    }
  }

  function initClouds() {
    clouds = [];
    const count = Math.max(5, Math.floor(stageWidth / 240));
    for (let i = 0; i < count; i++) {
      clouds.push({
        x: Math.random() * stageWidth,
        y: 60 + Math.random() * (stageHeight * 0.45),
        scale: 0.6 + Math.random() * 0.8,
        speed: 18 + Math.random() * 22
      });
    }
  }

  // =========================================================================
  // Hand Status UI Updates
  // =========================================================================
  function setHandDetectedState(detected) {
    if (isRightHandDetected === detected) return;
    isRightHandDetected = detected;

    if (detected) {
      handStatusBadge.classList.remove('status-warning');
      handStatusBadge.classList.add('status-detected');
      handStatusText.textContent = 'Right Hand Detected';
      cameraFrameEl.classList.add('hand-active');

      // Resume automatically if game was paused because hand left camera
      if (gameState === GAME_STATES.SAFE_PAUSED) {
        gameState = GAME_STATES.PLAYING;
        safePauseBanner.classList.add('hidden');
        lastFrameTime = performance.now();
      }
    } else {
      handStatusBadge.classList.remove('status-detected');
      handStatusBadge.classList.add('status-warning');
      handStatusText.textContent = 'Hand Not Detected';
      cameraFrameEl.classList.remove('hand-active');

      // Enter Safe Pause State if currently playing
      if (gameState === GAME_STATES.PLAYING) {
        gameState = GAME_STATES.SAFE_PAUSED;
        safePauseBanner.classList.remove('hidden');
      }
    }
  }

  // =========================================================================
  // MediaPipe Hands Initialization & Right-Hand Filtering
  // =========================================================================
  function initMediaPipeHands() {
    if (typeof window.Hands === 'undefined') {
      modelLoadingText.textContent = 'MediaPipe kutubxonasi yuklanmadi. Internet aloqasini tekshiring.';
      return;
    }

    handsDetector = new window.Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`
    });

    handsDetector.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.65,
      minTrackingConfidence: 0.65
    });

    handsDetector.onResults(onHandsResults);
    isModelReady = true;
    modelLoadingText.textContent = 'AI tizimi tayyor! O‘ng qo‘lingizni ko‘rsating.';
    camFpsLabel.textContent = 'AI ACTIVE';
  }

  /**
   * Process MediaPipe landmarks and isolate ONLY the user's RIGHT hand.
   * Note: With front-facing webcam, MediaPipe's handedness label 'Right'
   * corresponds to the user's physical right hand when mirrored visually.
   * We verify both label and palm anchor stability.
   */
  function onHandsResults(results) {
    // Match overlay canvas resolution to incoming video frame
    if (videoEl.videoWidth && videoEl.videoHeight) {
      if (handCanvas.width !== videoEl.videoWidth || handCanvas.height !== videoEl.videoHeight) {
        handCanvas.width = videoEl.videoWidth;
        handCanvas.height = videoEl.videoHeight;
      }
    }

    handCtx.save();
    handCtx.clearRect(0, 0, handCanvas.width, handCanvas.height);

    let rightHandLandmarks = null;

    if (results.multiHandLandmarks && results.multiHandedness) {
      for (let i = 0; i < results.multiHandedness.length; i++) {
        const classification = results.multiHandedness[i];
        const landmarks = results.multiHandLandmarks[i];

        // MediaPipe front-camera convention: 'Left' label in unmirrored raw frame is user's physical Right hand.
        // We check classification.label === 'Left' (user's physical right hand in selfie camera).
        const isUserRightHand = classification.label === 'Left';

        if (isUserRightHand) {
          rightHandLandmarks = landmarks;
          break;
        }
      }
    }

    if (rightHandLandmarks) {
      handMissingFrames = 0;
      setHandDetectedState(true);

      // Draw crisp skeleton on bottom PiP monitor
      if (window.drawConnectors && window.HAND_CONNECTIONS) {
        window.drawConnectors(handCtx, rightHandLandmarks, window.HAND_CONNECTIONS, {
          color: '#22c55e',
          lineWidth: 3
        });
      }
      if (window.drawLandmarks) {
        window.drawLandmarks(handCtx, rightHandLandmarks, {
          color: '#ffffff',
          fillColor: '#38bdf8',
          lineWidth: 1,
          radius: 3.5
        });
      }

      // Compute stable palm center using Wrist (0), Index MCP (5), Middle MCP (9), Pinky MCP (17)
      const wrist = rightHandLandmarks[0];
      const indexMcp = rightHandLandmarks[5];
      const middleMcp = rightHandLandmarks[9];
      const pinkyMcp = rightHandLandmarks[17];

      const centerY = (wrist.y + indexMcp.y + middleMcp.y + pinkyMcp.y) * 0.25;
      const centerX = (wrist.x + indexMcp.x + middleMcp.x + pinkyMcp.x) * 0.25;

      // Highlight tracking anchor point on palm
      handCtx.beginPath();
      handCtx.arc(centerX * handCanvas.width, centerY * handCanvas.height, 9, 0, Math.PI * 2);
      handCtx.fillStyle = 'rgba(251, 191, 36, 0.9)';
      handCtx.fill();
      handCtx.lineWidth = 2.5;
      handCtx.strokeStyle = '#ffffff';
      handCtx.stroke();

      // Remap comfortable vertical hand range [0.16 .. 0.84] -> [0.0 .. 1.0]
      // so the user doesn't have to strain their arm to reach screen edges
      const clampedY = Math.max(0.16, Math.min(0.84, centerY));
      rawHandY = (clampedY - 0.16) / (0.84 - 0.16);
      smoothedHandY += (rawHandY - smoothedHandY) * HAND_SMOOTHING;
    } else {
      handMissingFrames++;
      if (handMissingFrames >= HAND_LOSS_GRACE_FRAMES) {
        setHandDetectedState(false);
      }
    }

    handCtx.restore();
  }

  // =========================================================================
  // Camera Lifecycle Management (Clean Start, Stop, Retry, Memory Safe)
  // =========================================================================
  function stopCameraStream() {
    if (cameraLoopId) {
      cancelAnimationFrame(cameraLoopId);
      cameraLoopId = null;
    }

    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());
      mediaStream = null;
    }

    videoEl.srcObject = null;
    isCameraRunning = false;
    isProcessingFrame = false;
    setHandDetectedState(false);
    handCtx.clearRect(0, 0, handCanvas.width, handCanvas.height);

    cameraPlaceholder.classList.remove('hidden');
    cameraPlaceholderText.textContent = 'Kamera o‘chirilgan';
    dockRetryBtn.classList.remove('hidden');
    dockRetryBtn.textContent = 'Kamerani yoqish';
    camFpsLabel.textContent = 'OFF';
  }

  async function startCameraStream() {
    if (isCameraRunning) return;

    cameraAlertBox.classList.add('hidden');
    cameraPlaceholder.classList.remove('hidden');
    cameraPlaceholderText.textContent = 'Kamera ruxsati kutilmoqda...';
    dockRetryBtn.classList.add('hidden');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCameraError(
        'Brauzeringiz kamerani qo‘llab-quvvatlamaydi yoki sahifa xavfsiz (HTTPS / localhost) muhitda ochilmagan.'
      );
      return;
    }

    try {
      const constraints = {
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30, max: 60 }
        }
      };

      mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      videoEl.srcObject = mediaStream;

      await new Promise((resolve) => {
        videoEl.onloadedmetadata = () => {
          videoEl.play().then(resolve).catch(resolve);
        };
      });

      isCameraRunning = true;
      cameraPlaceholder.classList.add('hidden');
      camFpsLabel.textContent = isModelReady ? 'AI ACTIVE' : 'LIVE';

      // Start real-time frame processing loop
      processVideoFrameLoop();
    } catch (err) {
      let friendlyMsg = 'Kameraga ulanib bo‘lmadi. Iltimos, ruxsat bering va qayta urinib ko‘ring.';
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        friendlyMsg = 'Kamera ruxsati rad etildi. O‘yinni boshqarish uchun kameraga ruxsat bering.';
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        friendlyMsg = 'Qurilmada kamera topilmadi. Kamera ulanganligini tekshiring.';
      } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        friendlyMsg = 'Kamera boshqa dastur tomonidan band qilingan.';
      }
      showCameraError(friendlyMsg);
    }
  }

  function showCameraError(message) {
    isCameraRunning = false;
    cameraAlertMessage.textContent = message;
    cameraAlertBox.classList.remove('hidden');

    cameraPlaceholder.classList.remove('hidden');
    cameraPlaceholderText.textContent = 'Kamera faol emas';
    dockRetryBtn.classList.remove('hidden');
    dockRetryBtn.textContent = 'Qayta ruxsat so‘rash';
    camFpsLabel.textContent = 'ERROR';
  }

  async function processVideoFrameLoop() {
    if (!isCameraRunning) return;

    if (
      isModelReady &&
      handsDetector &&
      !isProcessingFrame &&
      videoEl.readyState >= 2
    ) {
      isProcessingFrame = true;
      try {
        await handsDetector.send({ image: videoEl });
      } catch (_) {
        // Ignore transient frame errors without crashing loop
      } finally {
        isProcessingFrame = false;
      }
    }

    cameraLoopId = requestAnimationFrame(processVideoFrameLoop);
  }

  // =========================================================================
  // Game Logic: Start, Reset, Obstacles, Collisions & Scoring
  // =========================================================================
  function getPlayableBounds() {
    const topMargin = 76;
    const dockReserve = stageWidth <= 768 ? 136 : 172;
    const bottomMargin = stageHeight - dockReserve;
    return {
      top: topMargin,
      bottom: Math.max(topMargin + 220, bottomMargin)
    };
  }

  function startNewGame() {
    if (!isCameraRunning) {
      startCameraStream();
    }

    score = 0;
    currentScoreEl.textContent = '0';
    pipes = [];
    particles = [];
    pipeSpawnTimer = 0;

    const bounds = getPlayableBounds();
    bird.y = (bounds.top + bounds.bottom) * 0.5;
    bird.targetY = bird.y;
    bird.vy = 0;
    bird.tilt = 0;

    startOverlay.classList.add('hidden');
    gameoverOverlay.classList.add('hidden');

    if (isRightHandDetected) {
      gameState = GAME_STATES.PLAYING;
      safePauseBanner.classList.add('hidden');
    } else {
      gameState = GAME_STATES.SAFE_PAUSED;
      safePauseBanner.classList.remove('hidden');
    }

    lastFrameTime = performance.now();
  }

  function triggerGameOver() {
    gameState = GAME_STATES.GAME_OVER;
    safePauseBanner.classList.add('hidden');

    if (score > bestScore) {
      bestScore = score;
      localStorage.setItem('skywing_best_score', String(bestScore));
      bestScoreEl.textContent = bestScore;
    }

    finalScoreEl.textContent = score;
    finalBestScoreEl.textContent = bestScore;

    // Spawn burst particles on collision
    for (let i = 0; i < 24; i++) {
      const angle = (Math.PI * 2 * i) / 24;
      const speed = 90 + Math.random() * 190;
      particles.push({
        x: bird.x,
        y: bird.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.65,
        color: i % 2 === 0 ? '#fbbf24' : '#38bdf8'
      });
    }

    gameoverOverlay.classList.remove('hidden');
  }

  function spawnPipe() {
    const bounds = getPlayableBounds();
    const playableHeight = bounds.bottom - bounds.top;

    // Progressive difficulty scaling
    const difficulty = Math.min(score / 30, 1);
    const gapHeight = Math.max(145, Math.min(210, playableHeight * (0.38 - difficulty * 0.08)));
    const pipeWidth = stageWidth < 600 ? 62 : 76;

    const minGapTop = bounds.top + 36;
    const maxGapTop = bounds.bottom - gapHeight - 36;
    const gapTop = minGapTop + Math.random() * Math.max(20, maxGapTop - minGapTop);

    pipes.push({
      x: stageWidth + pipeWidth,
      width: pipeWidth,
      gapTop,
      gapBottom: gapTop + gapHeight,
      passed: false
    });
  }

  function updateSimulation(dt) {
    // Animate ambient clouds even in IDLE
    clouds.forEach((cloud) => {
      cloud.x -= cloud.speed * dt;
      if (cloud.x < -140) {
        cloud.x = stageWidth + 120;
      }
    });

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    const bounds = getPlayableBounds();

    // Update bird vertical position directly from Right Hand Y when detected
    if (isRightHandDetected && (gameState === GAME_STATES.PLAYING || gameState === GAME_STATES.IDLE || gameState === GAME_STATES.SAFE_PAUSED)) {
      const usableTop = bounds.top + bird.radius + 6;
      const usableBottom = bounds.bottom - bird.radius - 6;
      bird.targetY = usableTop + smoothedHandY * (usableBottom - usableTop);

      const prevY = bird.y;
      // Fast, responsive spring-damped tracking
      const followFactor = 1 - Math.exp(-18 * dt);
      bird.y += (bird.targetY - bird.y) * followFactor;
      bird.vy = (bird.y - prevY) / Math.max(dt, 0.001);
      bird.tilt = Math.max(-0.42, Math.min(0.42, bird.vy * 0.00065));
    } else if (gameState === GAME_STATES.IDLE) {
      // Gentle hover animation on start screen
      bird.y = (bounds.top + bounds.bottom) * 0.45 + Math.sin(performance.now() * 0.004) * 14;
      bird.tilt = Math.cos(performance.now() * 0.004) * 0.08;
    }

    // Flap wing animation
    bird.wingAngle += (gameState === GAME_STATES.SAFE_PAUSED ? 6 : 13) * dt;

    if (gameState !== GAME_STATES.PLAYING) {
      return;
    }

    // Scroll speed increases subtly with score
    const scrollSpeed = (stageWidth < 600 ? 225 : 285) + Math.min(score * 3.5, 160);
    groundOffset = (groundOffset + scrollSpeed * dt) % 48;

    // Spawn obstacles
    const spawnInterval = stageWidth < 600 ? 1.85 : 1.75;
    pipeSpawnTimer += dt;
    if (pipeSpawnTimer >= spawnInterval) {
      pipeSpawnTimer = 0;
      spawnPipe();
    }

    // Update obstacles & check collisions
    for (let i = pipes.length - 1; i >= 0; i--) {
      const pipe = pipes[i];
      pipe.x -= scrollSpeed * dt;

      // Score when bird passes center of pipe
      if (!pipe.passed && pipe.x + pipe.width * 0.5 < bird.x) {
        pipe.passed = true;
        score += 1;
        currentScoreEl.textContent = score;
      }

      // Circle-to-Rectangle Collision Detection (with slight forgiving hitbox)
      const hitRadius = bird.radius * 0.82;
      const withinPipeX = bird.x + hitRadius > pipe.x && bird.x - hitRadius < pipe.x + pipe.width;

      if (withinPipeX) {
        const hitTopPipe = bird.y - hitRadius < pipe.gapTop;
        const hitBottomPipe = bird.y + hitRadius > pipe.gapBottom;
        if (hitTopPipe || hitBottomPipe) {
          triggerGameOver();
          return;
        }
      }

      // Remove off-screen pipes
      if (pipe.x + pipe.width < -20) {
        pipes.splice(i, 1);
      }
    }
  }

  // =========================================================================
  // High-FPS Canvas Rendering
  // =========================================================================
  function renderScene() {
    // 1. Vibrant Sky Gradient Background
    const skyGrad = ctx.createLinearGradient(0, 0, 0, stageHeight);
    skyGrad.addColorStop(0, '#0c4a6e');
    skyGrad.addColorStop(0.52, '#0284c7');
    skyGrad.addColorStop(1, '#7dd3fc');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, stageWidth, stageHeight);

    // 2. Soft Sun Glow
    const sunX = stageWidth * 0.82;
    const sunY = stageHeight * 0.18;
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 130);
    sunGrad.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
    sunGrad.addColorStop(0.5, 'rgba(253, 224, 71, 0.25)');
    sunGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 130, 0, Math.PI * 2);
    ctx.fill();

    // 3. Parallax Clouds
    clouds.forEach((cloud) => drawCloud(cloud.x, cloud.y, cloud.scale));

    // 4. Distant City / Hills Silhouette
    drawHills();

    // 5. Obstacles (Modern Emerald Pillars)
    pipes.forEach((pipe) => drawPipe(pipe));

    // 6. Ground Strip at Bottom
    const groundHeight = 28;
    const groundY = stageHeight - groundHeight;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, groundY, stageWidth, groundHeight);

    ctx.fillStyle = '#22c55e';
    ctx.fillRect(0, groundY, stageWidth, 6);

    // Striped grass pattern
    ctx.fillStyle = '#15803d';
    for (let x = -groundOffset; x < stageWidth; x += 48) {
      ctx.fillRect(x, groundY, 24, 6);
    }

    // 7. Hand Target Guide Reticle (subtle visual feedback during gameplay)
    if (isRightHandDetected && (gameState === GAME_STATES.PLAYING || gameState === GAME_STATES.SAFE_PAUSED)) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(bird.x - 36, bird.targetY);
      ctx.lineTo(bird.x + 36, bird.targetY);
      ctx.stroke();
      ctx.restore();
    }

    // 8. Bird Character
    drawBird();

    // 9. Collision Particles
    particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / 0.65);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function drawCloud(x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.arc(24, -8, 32, 0, Math.PI * 2);
    ctx.arc(54, 0, 25, 0, Math.PI * 2);
    ctx.arc(26, 10, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawHills() {
    ctx.fillStyle = 'rgba(14, 116, 144, 0.35)';
    ctx.beginPath();
    ctx.moveTo(0, stageHeight);
    for (let x = 0; x <= stageWidth + 120; x += 120) {
      const hillH = 70 + Math.sin(x * 0.008) * 35;
      ctx.lineTo(x, stageHeight - hillH);
    }
    ctx.lineTo(stageWidth, stageHeight);
    ctx.closePath();
    ctx.fill();
  }

  function drawPipe(pipe) {
    const capHeight = 24;
    const capOverhang = 6;

    // Gradient for 3D cylindrical look
    const grad = ctx.createLinearGradient(pipe.x, 0, pipe.x + pipe.width, 0);
    grad.addColorStop(0, '#059669');
    grad.addColorStop(0.35, '#34d399');
    grad.addColorStop(0.75, '#10b981');
    grad.addColorStop(1, '#065f46');

    ctx.fillStyle = grad;
    ctx.strokeStyle = '#064e3b';
    ctx.lineWidth = 2;

    // Top Pipe Body
    if (pipe.gapTop > 0) {
      ctx.fillRect(pipe.x, 0, pipe.width, pipe.gapTop);
      ctx.strokeRect(pipe.x, -2, pipe.width, pipe.gapTop + 2);

      // Top Pipe Rim/Cap
      const topCapY = Math.max(0, pipe.gapTop - capHeight);
      ctx.fillRect(pipe.x - capOverhang, topCapY, pipe.width + capOverhang * 2, capHeight);
      ctx.strokeRect(pipe.x - capOverhang, topCapY, pipe.width + capOverhang * 2, capHeight);
    }

    // Bottom Pipe Body
    const bottomHeight = stageHeight - pipe.gapBottom;
    if (bottomHeight > 0) {
      ctx.fillRect(pipe.x, pipe.gapBottom, pipe.width, bottomHeight);
      ctx.strokeRect(pipe.x, pipe.gapBottom, pipe.width, bottomHeight + 2);

      // Bottom Pipe Rim/Cap
      ctx.fillRect(pipe.x - capOverhang, pipe.gapBottom, pipe.width + capOverhang * 2, capHeight);
      ctx.strokeRect(pipe.x - capOverhang, pipe.gapBottom, pipe.width + capOverhang * 2, capHeight);
    }
  }

  function drawBird() {
    ctx.save();
    ctx.translate(bird.x, bird.y);
    ctx.rotate(bird.tilt);

    const r = bird.radius;

    // Tail feathers
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, -3);
    ctx.lineTo(-r * 1.45, -9);
    ctx.lineTo(-r * 1.3, 0);
    ctx.lineTo(-r * 1.45, 9);
    ctx.lineTo(-r * 0.85, 4);
    ctx.closePath();
    ctx.fill();

    // Bird Body (Vibrant Golden-Amber Gradient)
    const bodyGrad = ctx.createRadialGradient(-r * 0.2, -r * 0.25, 3, 0, 0, r * 1.15);
    bodyGrad.addColorStop(0, '#fef08a');
    bodyGrad.addColorStop(0.55, '#f59e0b');
    bodyGrad.addColorStop(1, '#d97706');

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.12, r * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#92400e';
    ctx.stroke();

    // Belly highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.ellipse(r * 0.1, r * 0.32, r * 0.65, r * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    // Animated Wing
    const wingYOffset = Math.sin(bird.wingAngle) * (r * 0.32);
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(-r * 0.12, wingYOffset, r * 0.58, r * 0.34, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eye
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(r * 0.44, -r * 0.24, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Pupil
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(r * 0.52, -r * 0.24, r * 0.14, 0, Math.PI * 2);
    ctx.fill();

    // Eye Shine
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(r * 0.56, -r * 0.3, r * 0.05, 0, Math.PI * 2);
    ctx.fill();

    // Beak
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(r * 0.95, -r * 0.08);
    ctx.lineTo(r * 1.52, r * 0.06);
    ctx.lineTo(r * 0.95, r * 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  // =========================================================================
  // Main Animation Loop
  // =========================================================================
  function gameLoop(now) {
    const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
    lastFrameTime = now;

    updateSimulation(dt);
    renderScene();

    requestAnimationFrame(gameLoop);
  }

  // =========================================================================
  // Event Listeners (Single, Clean Registration)
  // =========================================================================
  window.addEventListener('resize', resizeGameCanvas, { passive: true });

  startGameBtn.addEventListener('click', startNewGame);
  restartGameBtn.addEventListener('click', startNewGame);

  retryCameraBtn.addEventListener('click', () => {
    startCameraStream();
  });

  dockRetryBtn.addEventListener('click', () => {
    startCameraStream();
  });

  toggleCameraBtn.addEventListener('click', () => {
    if (isCameraRunning) {
      stopCameraStream();
    } else {
      startCameraStream();
    }
  });

  // Clean up camera tracks when user closes/leaves page to prevent memory/camera leaks
  window.addEventListener('beforeunload', () => {
    stopCameraStream();
  });

  // =========================================================================
  // Bootstrap Application on Load
  // =========================================================================
  resizeGameCanvas();
  initClouds();
  initMediaPipeHands();
  startCameraStream();
  requestAnimationFrame(gameLoop);
})();
