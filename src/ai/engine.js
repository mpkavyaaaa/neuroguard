import {
    angleBetweenPoints,
    isHoldingObject,
} from './angleCalculator';
import { TremorEngine } from './tremorEngine';

const SOFT_THRESHOLD = 30;
const CRITICAL_THRESHOLD = 60;
const RESET_THRESHOLD = 20;
const COOLDOWN_MS = 2000;

export class AIEngine {
    constructor() {
        this.tremorEngine = new TremorEngine();

        // Tilt State
        this.softActive = false;
        this.criticalActive = false;
        this.lastSpeechTime = 0;
        this.synth = window.speechSynthesis || null;

        // Activity State
        this.currentState = 'Idle';

        // Counters (0-30)
        this.drinkCounter = 0;
        this.standingCounter = 0;
        this.sittingCounter = 0;

        // Track drink completions
        this.wasDrinking = false;
        this.drinkSuccessCount = 0;
    }

    _speak(message) {
        if (!this.synth) return;
        this.synth.cancel();
        const utterance = new SpeechSynthesisUtterance(message);
        utterance.rate = 0.9;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;
        this.synth.speak(utterance);
    }

    /**
     * @param {Array} poseLandmarks     – 2D normalized landmarks from pose
     * @param {Array} poseWorldLandmarks – 3D world landmarks from pose (for standing/sitting)
     * @param {Array} handLandmarks      – hand landmark array (21 points) or null
     * @param {number} tilt              – smoothed tilt degree value
     */
    processFrame(poseLandmarks, poseWorldLandmarks, handLandmarks, tilt) {
        // 1. Tremor Processing
        let tremorLevel = 0;
        let stabilityScore = 0;
        if (handLandmarks && handLandmarks.length > 0) {
            tremorLevel = this.tremorEngine.update(handLandmarks[0]);
            stabilityScore = this.tremorEngine.getStabilityScore();
        } else {
            tremorLevel = this.tremorEngine.getScore();
            stabilityScore = this.tremorEngine.getStabilityScore();
        }

        // 2. Deterministic Tilt Alert Logic
        const now = Date.now();
        const cooldownPassed = (now - this.lastSpeechTime) > COOLDOWN_MS;
        const validGrip = isHoldingObject(handLandmarks);

        if (tilt >= CRITICAL_THRESHOLD) {
            if (!this.criticalActive && cooldownPassed && validGrip) {
                this._speak("Danger. Tilt angle is too high.");
                this.criticalActive = true;
                this.softActive = true;
                this.lastSpeechTime = now;
            }
        } else if (tilt >= SOFT_THRESHOLD) {
            if (!this.softActive && cooldownPassed && validGrip) {
                this._speak("Please hold the cup straight.");
                this.softActive = true;
                this.lastSpeechTime = now;
            }
        } else if (tilt < RESET_THRESHOLD) {
            this.softActive = false;
            this.criticalActive = false;
        }

        // 3. Body detection guard
        const bodyDetected = poseLandmarks && poseLandmarks.length >= 29;
        if (!bodyDetected) {
            this._decayCounters();
            return {
                activity: this.currentState,
                isDrinking: this.currentState === 'Drinking',
                stabilityScore,
                tremorLevel,
                bodyDetected: false,
                confidence: 0,
                drinkSuccessCount: this.drinkSuccessCount,
            };
        }

        // -------------------------------------------------------
        // DRINKING DETECTION (Section 2)
        // Uses poseLandmarks (2D) for wrist-to-nose + handLandmarks for grip
        // -------------------------------------------------------
        const nose = poseLandmarks[0];
        const leftShoulder = poseLandmarks[11];
        const rightShoulder = poseLandmarks[12];
        const leftElbow = poseLandmarks[13];
        const rightElbow = poseLandmarks[14];
        const leftWristPose = poseLandmarks[15];
        const rightWristPose = poseLandmarks[16];

        // Calculate wrist-to-nose distance for each hand (normalized 2D)
        const leftWristDist = Math.sqrt(
            Math.pow(leftWristPose.x - nose.x, 2) +
            Math.pow(leftWristPose.y - nose.y, 2)
        );
        const rightWristDist = Math.sqrt(
            Math.pow(rightWristPose.x - nose.x, 2) +
            Math.pow(rightWristPose.y - nose.y, 2)
        );
        const wristToNoseDistance = Math.min(leftWristDist, rightWristDist);

        // Elbow angles
        const leftElbowAngle = angleBetweenPoints(leftShoulder, leftElbow, leftWristPose);
        const rightElbowAngle = angleBetweenPoints(rightShoulder, rightElbow, rightWristPose);
        const elbowValid = leftElbowAngle < 110 || rightElbowAngle < 110;

        // Grip via hand landmarks
        const gripDetected = isHoldingObject(handLandmarks);

        // All 4 drinking conditions
        const drinkCondition =
            wristToNoseDistance < 0.12 &&
            elbowValid &&
            tilt > 15 &&
            gripDetected;

        if (drinkCondition) {
            this.drinkCounter = Math.min(this.drinkCounter + 1, 30);
        } else {
            this.drinkCounter = Math.max(this.drinkCounter - 1, 0);
        }

        // -------------------------------------------------------
        // STANDING / SITTING DETECTION (Section 3)
        // Uses poseWorldLandmarks (3D) for vertical logic
        // -------------------------------------------------------
        const hasWorldLandmarks = poseWorldLandmarks && poseWorldLandmarks.length >= 29;

        let leftKneeAngle = 180;
        let rightKneeAngle = 180;

        if (hasWorldLandmarks) {
            const wLeftHip = poseWorldLandmarks[23];
            const wRightHip = poseWorldLandmarks[24];
            const wLeftKnee = poseWorldLandmarks[25];
            const wRightKnee = poseWorldLandmarks[26];
            const wLeftAnkle = poseWorldLandmarks[27];
            const wRightAnkle = poseWorldLandmarks[28];

            leftKneeAngle = angleBetweenPoints(wLeftHip, wLeftKnee, wLeftAnkle);
            rightKneeAngle = angleBetweenPoints(wRightHip, wRightKnee, wRightAnkle);
        }

        // Standing: both knees > 165° for 20 frames
        const standingCondition = leftKneeAngle > 165 && rightKneeAngle > 165;
        if (standingCondition) {
            this.standingCounter = Math.min(this.standingCounter + 1, 30);
        } else {
            this.standingCounter = Math.max(this.standingCounter - 1, 0);
        }

        // Sitting: both knees between 60°-120° for 20 frames
        const leftSitting = leftKneeAngle >= 60 && leftKneeAngle <= 120;
        const rightSitting = rightKneeAngle >= 60 && rightKneeAngle <= 120;
        const sittingCondition = leftSitting && rightSitting;
        if (sittingCondition) {
            this.sittingCounter = Math.min(this.sittingCounter + 1, 30);
        } else {
            this.sittingCounter = Math.max(this.sittingCounter - 1, 0);
        }

        // -------------------------------------------------------
        // ACTIVITY STATE MACHINE (Section 4)
        // Priority: Drinking > Standing > Sitting > Idle
        // Only change when new state's counter exceeds current confidence
        // -------------------------------------------------------
        let activeCounterVal = 0;
        if (this.currentState === 'Drinking') activeCounterVal = this.drinkCounter;
        else if (this.currentState === 'Standing') activeCounterVal = this.standingCounter;
        else if (this.currentState === 'Sitting') activeCounterVal = this.sittingCounter;

        if (this.drinkCounter > 15 && this.drinkCounter >= activeCounterVal) {
            this.currentState = 'Drinking';
        } else if (this.standingCounter > 15 && this.standingCounter >= activeCounterVal) {
            this.currentState = 'Standing';
        } else if (this.sittingCounter > 15 && this.sittingCounter >= activeCounterVal) {
            this.currentState = 'Sitting';
        } else if (this.drinkCounter <= 5 && this.standingCounter <= 5 && this.sittingCounter <= 5) {
            this.currentState = 'Idle';
        }

        // Track drink completions (transition from Drinking → non-Drinking)
        const isDrinkingNow = this.currentState === 'Drinking';
        if (this.wasDrinking && !isDrinkingNow) {
            this.drinkSuccessCount++;
        }
        this.wasDrinking = isDrinkingNow;

        // Confidence percentage for current state
        const confidence = this._getConfidence();

        return {
            activity: this.currentState,
            isDrinking: isDrinkingNow,
            stabilityScore,
            tremorLevel,
            bodyDetected: true,
            confidence,
            drinkSuccessCount: this.drinkSuccessCount,
            debug: {
                wristToNoseDistance,
                leftElbowAngle,
                rightElbowAngle,
                leftKneeAngle,
                rightKneeAngle,
                drinkCounter: this.drinkCounter,
                standingCounter: this.standingCounter,
                sittingCounter: this.sittingCounter,
                gripDetected,
            }
        };
    }

    _getConfidence() {
        switch (this.currentState) {
            case 'Drinking': return Math.min(100, Math.round((this.drinkCounter / 30) * 100));
            case 'Standing': return Math.min(100, Math.round((this.standingCounter / 30) * 100));
            case 'Sitting': return Math.min(100, Math.round((this.sittingCounter / 30) * 100));
            default: return 0;
        }
    }

    _decayCounters() {
        this.drinkCounter = Math.max(this.drinkCounter - 2, 0);
        this.standingCounter = Math.max(this.standingCounter - 2, 0);
        this.sittingCounter = Math.max(this.sittingCounter - 2, 0);

        if (this.drinkCounter <= 5 && this.standingCounter <= 5 && this.sittingCounter <= 5) {
            this.currentState = 'Idle';
        }
    }

    reset() {
        this.tremorEngine.reset();
        this.softActive = false;
        this.criticalActive = false;
        this.lastSpeechTime = 0;
        this.currentState = 'Idle';
        this.drinkCounter = 0;
        this.standingCounter = 0;
        this.sittingCounter = 0;
        this.wasDrinking = false;
        this.drinkSuccessCount = 0;
    }
}
