/**
 * ==========================================================================
 * NARUTO RASENGAN - INTERACTIVE COMPUTER VISION SYSTEM (script.js)
 * ==========================================================================
 * Refactored for multi-instance support (one hand vs two hands) and
 * high-energy forward-push "Chakra Strike" webcam screen hits.
 * Includes lens crack effects, screen shake, and full-screen flashing.
 */
// --- Global Constants & Configurations ---
const DISTANCE_THRESHOLD = 0.25;      // Normalized distance (0 to 1) to merge into a Big Rasengan
const PUSH_THRESHOLD = 0.21;          // Hand scale size threshold to trigger a screen hit (strike)
const STRIKE_COOLDOWN_MS = 1200;      // Cooldown between strikes to prevent double triggers
// Cache DOM elements
const video = document.getElementById('webcam');
const canvas = document.getElementById('output-canvas');
const ctx = canvas.getContext('2d');
const startBtn = document.getElementById('start-btn');
const instructionsModal = document.getElementById('instructions-modal');
const notificationBanner = document.getElementById('notification-banner');
const notificationText = document.getElementById('notification-text');
const fpsCounter = document.getElementById('fps-counter');
// HUD indicators
const chakraStatus = document.getElementById('chakra-status');
const chargePercentage = document.getElementById('charge-percentage');
const chargeProgressBar = document.getElementById('charge-progress-bar');
const toggleLandmarks = document.getElementById('toggle-landmarks');
const togglePerformance = document.getElementById('toggle-performance');
// State Variables
let camera = null;
let hands = null;
let latestHandLandmarks = [];
let latestHandedness = [];
let isVideoReady = false;
let isProcessing = false;
// Screen alignment values (calculated based on aspect ratio fit)
let drawWidth = 0;
let drawHeight = 0;
let offsetX = 0;
let offsetY = 0;
// Performance Mode toggles
let isPerformanceMode = false;
let showLandmarks = false;
// Track FPS
let fps = 0;
let lastFpsUpdate = 0;
let frameCount = 0;
// --- Global Visual Effects System ---
let shakeIntensity = 0;
let flashAlpha = 0;
let activeImpacts = [];
let activeCracks = [];
let lastStrikeTime = 0;
// HUD Override message state (e.g. "CHAKRA STRIKE!")
let hudOverrideText = "";
let hudOverrideClass = "";
let hudOverrideEndTime = 0;
// Ambient background particles
const ambientParticles = [];
initAmbientParticles(30);
function initAmbientParticles(count) {
    for (let i = 0; i < count; i++) {
        ambientParticles.push({
            x: Math.random() * window.innerWidth,
            y: Math.random() * window.innerHeight,
            vx: (Math.random() - 0.5) * 0.8,
            vy: -0.5 - Math.random() * 1.0,
            size: 1 + Math.random() * 3,
            alpha: 0.1 + Math.random() * 0.4
        });
    }
}
// Global Burst particles array
let burstParticles = [];
// Array containing all current active Rasengan instances
let activeRasengans = [];
// --- Rasengan Instance Class ---
class RasenganInstance {
    constructor(type, handId) {
        this.type = type;             // 'normal' (one-handed) or 'big' (two-handed merged)
        this.handId = handId;         // 0, 1 (tracks specific hand) or -1 (merged)
        
        this.x = 0;
        this.y = 0;
        this.targetX = 0;
        this.targetY = 0;
        
        this.radius = 0;
        this.targetRadius = 0;
        
        this.chargeProgress = 0;
        this.chargeStartTime = performance.now();
        
        this.particles = [];
        this.sparks = [];
        this.lightningArcs = [];
        
        this.isFading = false;
        this.fadeAlpha = 1.0;
    }
    // Configure particle/spark counts depending on rendering settings
    get maxParticles() {
        if (isPerformanceMode) {
            return this.type === 'big' ? 100 : 40;
        }
        return this.type === 'big' ? 300 : 130;
    }
    get maxSparks() {
        if (isPerformanceMode) {
            return 8;
        }
        return this.type === 'big' ? 40 : 20;
    }
    // Update dimensions, internal particle simulations, and charge state
    update(time, targetX, targetY) {
        this.targetX = targetX;
        this.targetY = targetY;
        // Smooth coordinate movement (lerp)
        if (this.x === 0 && this.y === 0) {
            this.x = targetX;
            this.y = targetY;
        } else {
            this.x += (targetX - this.x) * 0.22;
            this.y += (targetY - this.y) * 0.22;
        }
        if (this.isFading) {
            this.fadeAlpha -= 0.12;
            this.targetRadius = 0;
            this.radius += (0 - this.radius) * 0.2;
            return;
        }
        // Charge levels
        const maxChargeTime = this.type === 'big' ? 4000 : 2000; // Normal reaches max in 2s
        const elapsed = time - this.chargeStartTime;
        this.chargeProgress = Math.min(elapsed / maxChargeTime, 1.0);
        // Size scaling
        if (this.type === 'big') {
            if (this.chargeProgress < 0.5) {
                this.targetRadius = 40 + (this.chargeProgress / 0.5) * 35; // 40 -> 75
            } else if (this.chargeProgress < 1.0) {
                this.targetRadius = 75 + ((this.chargeProgress - 0.5) / 0.5) * 30; // 75 -> 105
            } else {
                this.targetRadius = 105 + Math.sin(time * 0.01) * 5; // Pulse
            }
        } else {
            if (this.chargeProgress < 1.0) {
                this.targetRadius = 25 + this.chargeProgress * 30; // 25 -> 55
            } else {
                this.targetRadius = 55 + Math.sin(time * 0.01) * 3; // Minor pulse
            }
        }
        this.radius += (this.targetRadius - this.radius) * 0.15;
        // Spawn swirling particles
        const spawnCount = isPerformanceMode ? 1 : (this.type === 'big' ? 5 : 2);
        for (let i = 0; i < spawnCount; i++) {
            if (this.particles.length < this.maxParticles) {
                this.particles.push(new ChakraParticle(this.x, this.y, this.radius));
            }
        }
        // Spawn sparks
        if (Math.random() < (this.chargeProgress * 0.4 + 0.1)) {
            if (this.sparks.length < this.maxSparks) {
                this.sparks.push(new Spark(this.x, this.y, this.radius));
            }
        }
        // Lightning discharges for large Rasengan
        if (this.type === 'big' && this.chargeProgress >= 1.0 && !isPerformanceMode && Math.random() < 0.2) {
            if (this.lightningArcs.length < 3) {
                this.lightningArcs.push(new LightningArc(this.x, this.y, this.radius));
            }
        }
        // Update subclasses
        this.particles.forEach(p => p.update(this.x, this.y, this.radius));
        this.particles = this.particles.filter(p => p.life > 0);
        this.sparks.forEach(s => s.update());
        this.sparks = this.sparks.filter(s => s.life > 0);
        this.lightningArcs.forEach(la => la.update());
        this.lightningArcs = this.lightningArcs.filter(la => la.life > 0);
    }
    // Render this instance
    draw(ctx) {
        if (this.radius < 3 || this.fadeAlpha <= 0) return;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = this.fadeAlpha;
        // 1. Draw glowing blue aura
        const auraGlow = ctx.createRadialGradient(this.x, this.y, this.radius * 0.1, this.x, this.y, this.radius * 1.5);
        if (this.type === 'big') {
            auraGlow.addColorStop(0, 'rgba(0, 198, 255, 0.45)');
            auraGlow.addColorStop(0.5, 'rgba(0, 114, 255, 0.20)');
            auraGlow.addColorStop(1, 'rgba(0, 80, 255, 0)');
        } else {
            auraGlow.addColorStop(0, 'rgba(0, 210, 255, 0.35)');
            auraGlow.addColorStop(0.6, 'rgba(0, 110, 255, 0.15)');
            auraGlow.addColorStop(1, 'rgba(0, 80, 255, 0)');
        }
        ctx.fillStyle = auraGlow;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius * 1.5, 0, Math.PI * 2);
        ctx.fill();
        // 2. Draw nested orbiting rings
        const ringCount = isPerformanceMode ? 1 : (this.type === 'big' ? 3 : 2);
        for (let i = 0; i < ringCount; i++) {
            ctx.strokeStyle = `rgba(0, 210, 255, ${0.15 + (i * 0.05)})`;
            ctx.lineWidth = this.type === 'big' ? 1.5 : 1.0;
            ctx.save();
            ctx.translate(this.x, this.y);
            ctx.rotate(performance.now() * 0.002 * (i % 2 === 0 ? 1 : -1) + (i * Math.PI / 3));
            ctx.scale(1.2 + i * 0.12, 0.85 - i * 0.08);
            ctx.beginPath();
            ctx.arc(0, 0, this.radius * 0.8, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
        // 3. Draw energy particles & lightning
        this.particles.forEach(p => p.draw(ctx));
        this.sparks.forEach(s => s.draw(ctx));
        this.lightningArcs.forEach(la => la.draw(ctx));
        // 4. White core with glow shadows
        if (!isPerformanceMode) {
            ctx.shadowColor = '#00d2ff';
            ctx.shadowBlur = this.type === 'big' ? 26 : 14;
        }
        
        const coreGradient = ctx.createRadialGradient(this.x, this.y, this.radius * 0.05, this.x, this.y, this.radius * 0.6);
        coreGradient.addColorStop(0, '#ffffff');
        coreGradient.addColorStop(0.3, 'rgba(200, 245, 255, 0.95)');
        coreGradient.addColorStop(0.7, 'rgba(0, 162, 255, 0.5)');
        coreGradient.addColorStop(1, 'rgba(0, 80, 255, 0)');
        ctx.fillStyle = coreGradient;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius * 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
    // Trigger burst wave explosion
    triggerBurst(customCount = null) {
        let count = customCount;
        if (!count) {
            count = isPerformanceMode ? 30 : (this.type === 'big' ? 130 : 65);
        }
        
        for (let i = 0; i < count; i++) {
            burstParticles.push(new BurstParticle(this.x, this.y, this.radius));
        }
    }
}
// --- Advanced Screen Hit VFX Classes ---
/**
 * ScreenImpact: Expanding high-energy shockwave ring.
 */
class ScreenImpact {
    constructor(x, y, isBig = false) {
        this.x = x;
        this.y = y;
        this.radius = 10;
        this.maxRadius = Math.max(canvas.width, canvas.height) * (isBig ? 0.9 : 0.6);
        this.speed = isBig ? 28 : 20;
        this.alpha = 1.0;
        this.decay = isBig ? 0.035 : 0.05;
        this.isBig = isBig;
    }
    update() {
        this.radius += this.speed;
        this.alpha = Math.max(0, this.alpha - this.decay);
    }
    draw(ctx) {
        if (this.alpha <= 0) return;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        
        // Ring 1 (Primary shockwave)
        ctx.strokeStyle = this.isBig ? `rgba(255, 220, 100, ${this.alpha * 0.85})` : `rgba(0, 210, 255, ${this.alpha * 0.85})`;
        ctx.lineWidth = (this.isBig ? 18 : 10) * this.alpha;
        
        if (!isPerformanceMode) {
            ctx.shadowColor = this.isBig ? '#ffd700' : '#00d2ff';
            ctx.shadowBlur = 25 * this.alpha;
        }
        
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.stroke();
        // Ring 2 (Secondary offset wave)
        if (this.radius > 40) {
            ctx.strokeStyle = `rgba(0, 100, 255, ${this.alpha * 0.45})`;
            ctx.lineWidth = 5 * this.alpha;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.radius - 30, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.restore();
    }
}
/**
 * LensCrack: Procedurally draws sharp fracture lines to simulate camera cracking.
 */
class LensCrack {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.life = 35; // frames
        this.maxLife = this.life;
        this.branches = [];
        this.generateCracks();
    }
    generateCracks() {
        const numBranches = 5 + Math.floor(Math.random() * 4);
        for (let i = 0; i < numBranches; i++) {
            const baseAngle = (i / numBranches) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
            let currentX = this.x;
            let currentY = this.y;
            const segments = 3 + Math.floor(Math.random() * 3);
            const points = [{ x: currentX, y: currentY }];
            let segmentLength = 25 + Math.random() * 55;
            for (let j = 0; j < segments; j++) {
                // Jagged bending angle offset
                const angle = baseAngle + (Math.random() - 0.5) * 0.6;
                currentX += Math.cos(angle) * segmentLength;
                currentY += Math.sin(angle) * segmentLength;
                points.push({ x: currentX, y: currentY });
                segmentLength *= 0.65; // Diminish branch lengths
            }
            this.branches.push(points);
        }
    }
    update() {
        this.life--;
    }
    draw(ctx) {
        if (this.life <= 0) return;
        const alpha = this.life / this.maxLife;
        ctx.save();
        ctx.strokeStyle = `rgba(205, 242, 255, ${alpha * 0.9})`;
        ctx.lineWidth = 2.5 * alpha;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (!isPerformanceMode) {
            ctx.shadowColor = '#00d2ff';
            ctx.shadowBlur = 6 * alpha;
        }
        this.branches.forEach(points => {
            ctx.beginPath();
            ctx.moveTo(points[0].x, points[0].y);
            for (let i = 1; i < points.length; i++) {
                ctx.lineTo(points[i].x, points[i].y);
            }
            ctx.stroke();
        });
        ctx.restore();
    }
}
// --- Particle Sub-Classes ---
/**
 * ChakraParticle: Swirling streams of energy that rotate and spiral inwards.
 */
class ChakraParticle {
    constructor(cx, cy, radius) {
        this.reset(cx, cy, radius, true);
    }
    reset(cx, cy, radius, initialSpawn = false) {
        this.angle = Math.random() * Math.PI * 2;
        this.distance = radius * (1.15 + Math.random() * 0.5);
        this.radialSpeed = -(1.5 + Math.random() * 2.5);
        this.angularSpeed = (0.05 + Math.random() * 0.08) * (Math.random() > 0.4 ? 1 : -1);
        
        this.size = 1.0 + Math.random() * 2.0;
        this.maxLife = 30 + Math.floor(Math.random() * 30);
        this.life = initialSpawn ? Math.floor(Math.random() * this.maxLife) : this.maxLife;
        const colorPalette = [
            'rgba(0, 210, 255, ',
            'rgba(0, 110, 255, ',
            'rgba(180, 245, 255, ',
            'rgba(255, 255, 255, '
        ];
        this.colorBase = colorPalette[Math.floor(Math.random() * colorPalette.length)];
        this.history = [];
        this.maxHistory = isPerformanceMode ? 3 : 5 + Math.floor(Math.random() * 4);
    }
    update(cx, cy, radius) {
        this.life--;
        if (this.life <= 0 || radius < 5) return;
        const px = cx + Math.cos(this.angle) * this.distance;
        const py = cy + Math.sin(this.angle) * this.distance;
        this.history.push({ x: px, y: py });
        
        if (this.history.length > this.maxHistory) {
            this.history.shift();
        }
        this.angle += this.angularSpeed;
        this.distance += this.radialSpeed;
        if (this.distance < radius * 0.12) {
            this.reset(cx, cy, radius);
        }
    }
    draw(ctx) {
        if (this.history.length < 2) return;
        const alpha = this.life / this.maxLife;
        ctx.beginPath();
        ctx.moveTo(this.history[0].x, this.history[0].y);
        for (let i = 1; i < this.history.length; i++) {
            ctx.lineTo(this.history[i].x, this.history[i].y);
        }
        ctx.strokeStyle = this.colorBase + alpha * 0.75 + ')';
        ctx.lineWidth = this.size;
        ctx.lineCap = 'round';
        ctx.stroke();
    }
}
/**
 * Spark: Linear sparks shooting outwards from the core.
 */
class Spark {
    constructor(cx, cy, radius) {
        this.reset(cx, cy, radius);
    }
    reset(cx, cy, radius) {
        const angle = Math.random() * Math.PI * 2;
        const startDist = radius * 0.3;
        
        this.x = cx + Math.cos(angle) * startDist;
        this.y = cy + Math.sin(angle) * startDist;
        
        const velocity = 3.5 + Math.random() * 5.5;
        this.vx = Math.cos(angle) * velocity;
        this.vy = Math.sin(angle) * velocity;
        
        this.maxLife = 10 + Math.floor(Math.random() * 12);
        this.life = this.maxLife;
        this.size = 1.0 + Math.random() * 2.0;
    }
    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.vx *= 0.94;
        this.vy *= 0.94;
        this.life--;
    }
    draw(ctx) {
        const alpha = this.life / this.maxLife;
        ctx.beginPath();
        ctx.moveTo(this.x, this.y);
        ctx.lineTo(this.x - this.vx * 1.5, this.y - this.vy * 1.5);
        ctx.strokeStyle = `rgba(0, 230, 255, ${alpha * 0.85})`;
        ctx.lineWidth = this.size;
        ctx.lineCap = 'round';
        ctx.stroke();
    }
}
/**
 * LightningArc: Jagged electric arcs connecting the core to the outer boundary.
 */
class LightningArc {
    constructor(cx, cy, radius) {
        this.cx = cx;
        this.cy = cy;
        this.radius = radius;
        this.life = 4 + Math.floor(Math.random() * 4);
        this.maxLife = this.life;
        this.points = [];
        this.generatePoints();
    }
    generatePoints() {
        const angle = Math.random() * Math.PI * 2;
        const startDist = this.radius * 0.1;
        const endDist = this.radius * (0.95 + Math.random() * 0.2);
        
        const startX = this.cx + Math.cos(angle) * startDist;
        const startY = this.cy + Math.sin(angle) * startDist;
        const endX = this.cx + Math.cos(angle) * endDist;
        const endY = this.cy + Math.sin(angle) * endDist;
        
        this.points.push({ x: startX, y: startY });
        
        const segments = 4;
        for (let i = 1; i < segments; i++) {
            const ratio = i / segments;
            let px = startX + (endX - startX) * ratio;
            let py = startY + (endY - startY) * ratio;
            
            const displacement = (Math.random() - 0.5) * (this.radius * 0.18);
            const perpAngle = angle + Math.PI / 2;
            px += Math.cos(perpAngle) * displacement;
            py += Math.sin(perpAngle) * displacement;
            
            this.points.push({ x: px, y: py });
        }
        this.points.push({ x: endX, y: endY });
    }
    update() {
        this.life--;
    }
    draw(ctx) {
        if (this.points.length < 2) return;
        
        const alpha = this.life / this.maxLife;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(this.points[0].x, this.points[0].y);
        for (let i = 1; i < this.points.length; i++) {
            ctx.lineTo(this.points[i].x, this.points[i].y);
        }
        
        ctx.strokeStyle = `rgba(200, 245, 255, ${alpha * 0.95})`;
        ctx.lineWidth = 1.0 + Math.random() * 2.0;
        ctx.shadowColor = '#00d2ff';
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.restore();
    }
}
/**
 * BurstParticle: Outward-expanding explosion particles on release.
 */
class BurstParticle {
    constructor(x, y, radius) {
        this.x = x;
        this.y = y;
        
        const angle = Math.random() * Math.PI * 2;
        const spawnDistance = Math.random() * radius * 0.8;
        this.x += Math.cos(angle) * spawnDistance;
        this.y += Math.sin(angle) * spawnDistance;
        
        const speed = 4.0 + Math.random() * 12.0;
        this.vx = Math.cos(angle) * speed;
        this.vy = Math.sin(angle) * speed;
        
        this.maxLife = 22 + Math.floor(Math.random() * 20);
        this.life = this.maxLife;
        this.size = 2.0 + Math.random() * 3.5;
        
        const colorPalette = [
            'rgba(0, 210, 255, ',
            'rgba(0, 110, 255, ',
            'rgba(255, 255, 255, '
        ];
        this.colorBase = colorPalette[Math.floor(Math.random() * colorPalette.length)];
    }
    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.vx *= 0.93;
        this.vy *= 0.93;
        this.life--;
    }
    draw(ctx) {
        const alpha = this.life / this.maxLife;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fillStyle = this.colorBase + alpha * 0.9 + ')';
        ctx.fill();
    }
}
// --- Trigger Chakra Strike event ---
function triggerChakraStrike(x, y, isBig = false) {
    shakeIntensity = isBig ? 32 : 18;
    flashAlpha = isBig ? 0.80 : 0.55;
    
    // Add shockwaves and crack visuals
    activeImpacts.push(new ScreenImpact(x, y, isBig));
    activeCracks.push(new LensCrack(x, y));
    
    // Spawn massive explosion splash
    const burstCount = isBig ? 150 : 70;
    for (let i = 0; i < burstCount; i++) {
        burstParticles.push(new BurstParticle(x, y, isBig ? 100 : 50));
    }
    
    // Temporarily override HUD message
    hudOverrideText = isBig ? "⚡ SAGE STRIKE! ⚡" : "💥 CHAKRA IMPACT! 💥";
    hudOverrideClass = "status-strike";
    hudOverrideEndTime = performance.now() + 800;
}
// --- Layout and Camera Sizing Math ---
function calculateCoverDimensions() {
    const videoWidth = video.videoWidth || 640;
    const videoHeight = video.videoHeight || 480;
    const canvasWidth = canvas.width;
    const canvasHeight = canvas.height;
    const videoRatio = videoWidth / videoHeight;
    const canvasRatio = canvasWidth / canvasHeight;
    
    if (canvasRatio > videoRatio) {
        drawWidth = canvasWidth;
        drawHeight = canvasWidth / videoRatio;
        offsetX = 0;
        offsetY = (canvasHeight - drawHeight) / 2;
    } else {
        drawWidth = canvasHeight * videoRatio;
        drawHeight = canvasHeight;
        offsetX = (canvasWidth - drawWidth) / 2;
        offsetY = 0;
    }
}
function handleResize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    calculateCoverDimensions();
}
window.addEventListener('resize', handleResize);
handleResize();
// --- MediaPipe Hands Processing & Merger Logic ---
function onResults(results) {
    try {
        latestHandLandmarks = results.multiHandLandmarks || [];
        latestHandedness = results.multiHandedness || [];
        const now = performance.now();
        // 1. Process Pushed Forward Strikes (Chakra Strike)
        if (latestHandLandmarks.length > 0) {
            latestHandLandmarks.forEach((landmarks, index) => {
                if (!landmarks || landmarks.length < 10) return;
                const wrist = landmarks[0];
                const middleMCP = landmarks[9];
                if (!wrist || !middleMCP) return;
                
                // Calculate hand dimension relative to scale
                const handScale = Math.sqrt(
                    Math.pow(wrist.x - middleMCP.x, 2) + 
                    Math.pow(wrist.y - middleMCP.y, 2)
                );
                // If size crosses threshold and strike cooldown passed
                if (handScale > PUSH_THRESHOLD && (now - lastStrikeTime > STRIKE_COOLDOWN_MS)) {
                    // Map coordinates and mirror them to screen position
                    const targetPixelX = offsetX + middleMCP.x * drawWidth;
                    const targetPixelY = offsetY + middleMCP.y * drawHeight;
                    const strikeX = canvas.width - targetPixelX;
                    const strikeY = targetPixelY;
                    // Check if we have a Big Rasengan active (representing isBig = true)
                    const isBigActive = activeRasengans.some(r => r.type === 'big');
                    
                    triggerChakraStrike(strikeX, strikeY, isBigActive);
                    lastStrikeTime = now;
                    // Explode and expend active Rasengans
                    activeRasengans.forEach(r => r.triggerBurst(20));
                    activeRasengans = [];
                }
            });
        }
        // 2. Manage Rasengan Modes & Positioning Targets
        if (latestHandLandmarks.length === 0) {
            // Zero hands -> Fade and delete everything
            activeRasengans.forEach(r => {
                r.isFading = true;
                r.triggerBurst(10);
            });
            activeRasengans = [];
        }
        
        else if (latestHandLandmarks.length === 1) {
            // One hand -> Normal Rasengan
            const handLandmarks = latestHandLandmarks[0];
            if (!handLandmarks || handLandmarks.length < 10) return;
            const hand = handLandmarks[9];
            if (!hand) return;
            
            const targetX = offsetX + hand.x * drawWidth;
            const targetY = offsetY + hand.y * drawHeight;
            // Transition check
            if (activeRasengans.length !== 1 || activeRasengans[0].type !== 'normal') {
                // Burst and clean up any existing (e.g. big)
                activeRasengans.forEach(r => r.triggerBurst(15));
                
                // Start a fresh normal Rasengan tracking this hand index
                const newNormal = new RasenganInstance('normal', 0);
                newNormal.update(now, targetX, targetY);
                activeRasengans = [newNormal];
            } else {
                // Keep normal Rasengan updated
                activeRasengans[0].handId = 0;
                activeRasengans[0].targetX = targetX;
                activeRasengans[0].targetY = targetY;
            }
        }
        
        else if (latestHandLandmarks.length >= 2) {
            // Two hands -> check merge distance
            const handLandmarks0 = latestHandLandmarks[0];
            const handLandmarks1 = latestHandLandmarks[1];
            if (!handLandmarks0 || !handLandmarks1 || handLandmarks0.length < 10 || handLandmarks1.length < 10) return;
            
            const hand0 = handLandmarks0[9];
            const hand1 = handLandmarks1[9];
            if (!hand0 || !hand1) return;
            
            const dx = hand0.x - hand1.x;
            const dy = hand0.y - hand1.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < DISTANCE_THRESHOLD) {
                // Bring hands together -> Fusion into 1 BIG Rasengan
                const midX = (hand0.x + hand1.x) / 2;
                const midY = (hand0.y + hand1.y) / 2;
                const targetX = offsetX + midX * drawWidth;
                const targetY = offsetY + midY * drawHeight;
                if (activeRasengans.length !== 1 || activeRasengans[0].type !== 'big') {
                    // Carry over previous normal Rasengan charge progress if it was active
                    let carriedProgress = 0;
                    if (activeRasengans.length > 0) {
                        // Grab progress from the highest charged normal one
                        carriedProgress = Math.max(...activeRasengans.map(r => r.chargeProgress));
                        activeRasengans.forEach(r => r.triggerBurst(15));
                    }
                    const bigRasengan = new RasenganInstance('big', -1);
                    // Backdate starting time based on carried progress
                    bigRasengan.chargeStartTime = now - (carriedProgress * 4000);
                    bigRasengan.update(now, targetX, targetY);
                    activeRasengans = [bigRasengan];
                } else {
                    // Keep big Rasengan updated
                    activeRasengans[0].targetX = targetX;
                    activeRasengans[0].targetY = targetY;
                }
            } else {
                // Far apart -> Dual normal Rasengans (one for each hand)
                const targetX0 = offsetX + hand0.x * drawWidth;
                const targetY0 = offsetY + hand0.y * drawHeight;
                const targetX1 = offsetX + hand1.x * drawWidth;
                const targetY1 = offsetY + hand1.y * drawHeight;
                if (activeRasengans.length !== 2 || activeRasengans.some(r => r.type !== 'normal')) {
                    // Flush big Rasengan
                    activeRasengans.forEach(r => r.triggerBurst(15));
                    const normalLeft = new RasenganInstance('normal', 0);
                    const normalRight = new RasenganInstance('normal', 1);
                    
                    normalLeft.update(now, targetX0, targetY0);
                    normalRight.update(now, targetX1, targetY1);
                    
                    activeRasengans = [normalLeft, normalRight];
                } else {
                    // Track positions separately
                    activeRasengans[0].targetX = targetX0;
                    activeRasengans[0].targetY = targetY0;
                    activeRasengans[1].targetX = targetX1;
                    activeRasengans[1].targetY = targetY1;
                }
            }
        }
    } catch (err) {
        console.error("Error in onResults callback: ", err);
    }
}
// --- Main 60 FPS Render Loop ---
function animate(timestamp) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    // 1. Apply Screen Shake globally on the canvas context (affects webcam + particles)
    if (shakeIntensity > 0.1) {
        const dx = (Math.random() - 0.5) * shakeIntensity;
        const dy = (Math.random() - 0.5) * shakeIntensity;
        ctx.translate(dx, dy);
        shakeIntensity *= 0.88; // decay
    }
    if (isVideoReady) {
        try {
            // Draw mirrored webcam feed
            ctx.save();
            ctx.translate(canvas.width, 0);
            ctx.scale(-1, 1);
            if (video.videoWidth > 0 && video.videoHeight > 0) {
                ctx.drawImage(video, offsetX, offsetY, drawWidth, drawHeight);
            }
            
            // Draw hand landmarks skeleton overlays
            if (showLandmarks && latestHandLandmarks.length > 0 && window.drawConnectors) {
                for (const landmarks of latestHandLandmarks) {
                    if (!landmarks || landmarks.length === 0) continue;
                    const adjustedLandmarks = landmarks.map(lm => {
                        return {
                            x: (offsetX + lm.x * drawWidth) / canvas.width,
                            y: (offsetY + lm.y * drawHeight) / canvas.height,
                            z: lm.z
                        };
                    });
                    ctx.save();
                    ctx.scale(canvas.width, canvas.height);
                    window.drawConnectors(ctx, adjustedLandmarks, window.HAND_CONNECTIONS, {
                        color: 'rgba(0, 210, 255, 0.55)',
                        lineWidth: 2
                    });
                    window.drawLandmarks(ctx, adjustedLandmarks, {
                        color: '#ffffff',
                        lineWidth: 0.5,
                        radius: 2
                    });
                    ctx.restore();
                }
            }
            ctx.restore(); // Restores scale mirroring
        } catch (drawError) {
            console.error("Error drawing video frame or landmarks: ", drawError);
            ctx.restore(); // Safeguard restore
        }
        try {
            // 2. Draw global ambient particles
            ctx.fillStyle = '#ffffff';
            ambientParticles.forEach(p => {
                ctx.globalAlpha = p.alpha;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.globalAlpha = 1.0;
            // 3. Update & Draw Active Rasengans (mirrored offset calculations)
            activeRasengans.forEach(r => {
                const drawX = canvas.width - r.x; // Flip coordinate for unmirrored rendering
                const drawY = r.y;
                
                const originalX = r.x;
                r.x = drawX;
                
                r.update(timestamp);
                r.draw(ctx);
                
                r.x = originalX; // Restore for lerping
            });
            // 4. Update & Draw Burst explosions (drawn in normal screen coordinates)
            if (burstParticles.length > 0) {
                ctx.save();
                ctx.globalCompositeOperation = 'lighter';
                burstParticles.forEach(bp => {
                    bp.update();
                    bp.draw(ctx);
                });
                burstParticles = burstParticles.filter(bp => bp.life > 0);
                ctx.restore();
            }
            // 5. Update & Draw Shockwaves and cracks
            activeImpacts.forEach(impact => {
                impact.update();
                impact.draw(ctx);
            });
            activeImpacts = activeImpacts.filter(impact => impact.alpha > 0);
            activeCracks.forEach(crack => {
                crack.update();
                crack.draw(ctx);
            });
            activeCracks = activeCracks.filter(crack => crack.life > 0);
        } catch (fxError) {
            console.error("Error rendering visual effects: ", fxError);
        }
    } else {
        // Fallback: If webcam isn't active, render a loading background
        ctx.fillStyle = '#070b13';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        ctx.fillStyle = '#ffffff';
        ambientParticles.forEach(p => {
            p.y += p.vy;
            p.x += p.vx;
            if (p.y < -10) p.y = window.innerHeight + 10;
            ctx.globalAlpha = p.alpha;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = 1.0;
        ctx.fillStyle = '#8a9bb4';
        ctx.font = "14px 'Inter'";
        ctx.textAlign = 'center';
        ctx.fillText("WAITING FOR CHAKRA INITIALIZATION...", canvas.width / 2, canvas.height / 2 + 50);
    }
    ctx.restore(); // Restores shake translation
    // 6. Draw Screen-wide Hit Overlay (Flash)
    if (flashAlpha > 0.01) {
        ctx.fillStyle = `rgba(215, 245, 255, ${flashAlpha})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        flashAlpha *= 0.85; // Quick fade
    }
    // Update HUD progress display
    updateHUDGlobal();
    // FPS estimation
    updateFPS(timestamp);
    // Loop
    requestAnimationFrame(animate);
}
// --- Global HUD Status Synchronization ---
function updateHUDGlobal() {
    const now = performance.now();
    let stateStr = "STANDBY";
    let stateClass = "status-idle";
    let highestCharge = 0;
    // Check if we are displaying a strike override
    if (now < hudOverrideEndTime) {
        chakraStatus.innerText = hudOverrideText;
        chakraStatus.className = 'status-value ' + hudOverrideClass;
    } else {
        // Default statuses based on active modes
        if (latestHandLandmarks.length === 0) {
            stateStr = "STANDBY";
            stateClass = "status-idle";
        } else if (latestHandLandmarks.length === 1) {
            stateStr = "ONE-HANDED RASENGAN";
            stateClass = "status-detected";
        } else if (latestHandLandmarks.length >= 2) {
            const hasBig = activeRasengans.some(r => r.type === 'big');
            if (hasBig) {
                const bigInstance = activeRasengans.find(r => r.type === 'big');
                highestCharge = bigInstance ? bigInstance.chargeProgress : 0;
                
                if (highestCharge >= 1.0) {
                    stateStr = "BIG RASENGAN ACTIVE!";
                    stateClass = "status-max";
                } else {
                    stateStr = "CHARGING BIG RASENGAN...";
                    stateClass = "status-charging";
                }
            } else {
                stateStr = "DUAL RASENGAN ACTIVE";
                stateClass = "status-detected";
            }
        }
        
        chakraStatus.innerText = stateStr;
        chakraStatus.className = 'status-value ' + stateClass;
    }
    // Sync progress values (displays the maximum charge amongst all active Rasengans)
    if (activeRasengans.length > 0 && !activeRasengans[0].isFading) {
        highestCharge = Math.max(...activeRasengans.map(r => r.chargeProgress));
    }
    
    const pct = Math.floor(highestCharge * 100);
    chargePercentage.innerText = pct + '%';
    chargeProgressBar.style.width = pct + '%';
    if (pct === 100) {
        chargePercentage.style.textShadow = '0 0 15px #ffd700';
        chargePercentage.style.color = '#ffd700';
    } else {
        chargePercentage.style.textShadow = '0 0 10px var(--glow-color)';
        chargePercentage.style.color = 'var(--chakra-blue)';
    }
}
function updateFPS(now) {
    frameCount++;
    if (now - lastFpsUpdate >= 1000) {
        fps = Math.round((frameCount * 1000) / (now - lastFpsUpdate));
        frameCount = 0;
        lastFpsUpdate = now;
        fpsCounter.innerText = `FPS: ${fps}`;
    }
}
// --- App Initialization & Control Listeners ---
function initMediaPipe() {
    if (typeof Hands === 'undefined' || typeof Camera === 'undefined') {
        showNotification("MediaPipe SDK failed to load. Check internet connection.");
        return;
    }
    hands = new Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4/${file}`
    });
    hands.setOptions({
        maxNumHands: 2,
        modelComplexity: 1,
        minDetectionConfidence: 0.55,
        minTrackingConfidence: 0.55
    });
    hands.onResults(onResults);
}
function startCamera() {
    showNotification("Activating Webcam and Hand Detectors...", false);
    
    const onMetadataLoaded = () => {
        calculateCoverDimensions();
        isVideoReady = true;
    };
    // If metadata is already loaded, initialize immediately
    if (video.readyState >= 2) {
        onMetadataLoaded();
    } else {
        video.addEventListener('loadedmetadata', onMetadataLoaded, { once: true });
    }
    camera = new Camera(video, {
        onFrame: async () => {
            if (isVideoReady && !isProcessing) {
                isProcessing = true;
                try {
                    await hands.send({ image: video });
                } catch (error) {
                    console.error("MediaPipe hands.send error: ", error);
                } finally {
                    isProcessing = false;
                }
            }
        },
        width: 640,
        height: 480
    });
    camera.start()
        .then(() => {
            hideNotification();
        })
        .catch(err => {
            console.error("Camera start failed: ", err);
            showNotification("Webcam access denied. Please grant permissions and reload.");
        });
}
function showNotification(message, isError = true) {
    notificationText.innerText = message;
    notificationBanner.classList.remove('hidden');
    if (isError) {
        notificationBanner.style.borderColor = 'rgba(255, 74, 74, 0.35)';
        notificationText.style.color = '#ff4a4a';
    } else {
        notificationBanner.style.borderColor = 'rgba(0, 210, 255, 0.35)';
        notificationText.style.color = '#00d2ff';
    }
}
function hideNotification() {
    notificationBanner.classList.add('hidden');
}
toggleLandmarks.addEventListener('change', (e) => {
    showLandmarks = e.target.checked;
});
togglePerformance.addEventListener('change', (e) => {
    isPerformanceMode = e.target.checked;
    activeRasengans = [];
    burstParticles = [];
});
startBtn.addEventListener('click', () => {
    instructionsModal.classList.add('hidden');
    initMediaPipe();
    startCamera();
});
window.addEventListener('load', () => {
    requestAnimationFrame(animate);
});
