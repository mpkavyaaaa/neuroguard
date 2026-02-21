import {
    angleBetweenPoints,
    landmarkDistance,
    isHoldingObject,
    calcShoulderWidth,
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

    processFrame(poseLandmarks, handLandmarks, tilt) {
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

        // We only alert if there is a valid hand grip to avoid random alerts when hands are idle
        const validGrip = isHoldingObject(handLandmarks);

        if (tilt >= CRITICAL_THRESHOLD) {
            if (!this.criticalActive && cooldownPassed && validGrip) {
                this._speak("Danger. Tilt angle is too high.");
                this.criticalActive = true;
                this.softActive = true; // Implicitly lock soft so it doesn't fire on the way down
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

        // 3. Activity State Processing
        if (!poseLandmarks || poseLandmarks.length < 29) {
            this._decayCounters();
            return {
                activity: this.currentState,
                isDrinking: this.currentState === 'Drinking',
                stabilityScore,
                tremorLevel
            };
        }

        const leftShoulder = poseLandmarks[11];
        const rightShoulder = poseLandmarks[12];
        const leftElbow = poseLandmarks[13];
        const rightElbow = poseLandmarks[14];
        const leftWristPose = poseLandmarks[15];
        const rightWristPose = poseLandmarks[16];

        const leftHip = poseLandmarks[23];
        const rightHip = poseLandmarks[24];
        const leftKnee = poseLandmarks[25];
        const rightKnee = poseLandmarks[26];
        const leftAnkle = poseLandmarks[27];
        const rightAnkle = poseLandmarks[28];

        // Drink Condition overrides
        const nose = poseLandmarks[0];

        let wristToMouthRaw = 999;
        if (handLandmarks && handLandmarks.length > 0) {
            const wrist = handLandmarks[0];
            wristToMouthRaw = Math.sqrt(
                Math.pow(wrist.x - nose.x, 2) +
                Math.pow(wrist.y - nose.y, 2)
            );
        }

        const leftElbowAngle = angleBetweenPoints(leftShoulder, leftElbow, leftWristPose);
        const rightElbowAngle = angleBetweenPoints(rightShoulder, rightElbow, rightWristPose);
        const elbowValid = leftElbowAngle < 90 || rightElbowAngle < 90;

        const drinkCondition = (wristToMouthRaw < 0.08) && elbowValid;

        if (drinkCondition) {
            this.drinkCounter = Math.min(this.drinkCounter + 1, 30);
        } else {
            this.drinkCounter = 0;
        }

        // Standing / Sitting Conditions
        const leftKneeAngle = angleBetweenPoints(leftHip, leftKnee, leftAnkle);
        const rightKneeAngle = angleBetweenPoints(rightHip, rightKnee, rightAnkle);

        const standingCondition = leftKneeAngle > 160 && rightKneeAngle > 160;
        if (standingCondition) {
            this.standingCounter = Math.min(this.standingCounter + 1, 30);
        } else {
            this.standingCounter = 0;
        }

        // Hip drop verification (y grows downwards, so higher y means physically lower)
        // Assume hip.y being significantly lower (vertically dropped) means hip.y pushes closer to knee.y
        const leftHipDropped = leftHip.y > (leftKnee.y - 0.15);
        const rightHipDropped = rightHip.y > (rightKnee.y - 0.15);

        const leftSitting = leftKneeAngle >= 70 && leftKneeAngle <= 130 && leftHipDropped;
        const rightSitting = rightKneeAngle >= 70 && rightKneeAngle <= 130 && rightHipDropped;

        const sittingCondition = leftSitting && rightSitting;
        if (sittingCondition) {
            this.sittingCounter = Math.min(this.sittingCounter + 1, 30);
        } else {
            this.sittingCounter = 0;
        }

        // 4. State Machine Evaluation
        // Priority: Drinking > Standing > Sitting > Idle
        let activeCounterVal = 0;

        // Find current state's counter value for comparison
        if (this.currentState === 'Drinking') activeCounterVal = this.drinkCounter;
        else if (this.currentState === 'Standing') activeCounterVal = this.standingCounter;
        else if (this.currentState === 'Sitting') activeCounterVal = this.sittingCounter;

        if (this.drinkCounter >= 15 && this.drinkCounter >= activeCounterVal) {
            this.currentState = 'Drinking';
        } else if (this.standingCounter >= 20 && this.standingCounter >= activeCounterVal) {
            this.currentState = 'Standing';
        } else if (this.sittingCounter >= 20 && this.sittingCounter >= activeCounterVal) {
            this.currentState = 'Sitting';
        } else if (this.drinkCounter < 15 && this.standingCounter < 20 && this.sittingCounter < 20) {
            this.currentState = 'Idle';
        }

        return {
            activity: this.currentState,
            isDrinking: this.currentState === 'Drinking',
            stabilityScore,
            tremorLevel,
            debug: {
                wristToMouthRaw,
                leftElbowAngle,
                rightElbowAngle,
                leftKneeAngle,
                rightKneeAngle,
                drinkCounter: this.drinkCounter,
                standingCounter: this.standingCounter,
                sittingCounter: this.sittingCounter
            }
        };
    }

    _decayCounters() {
        this.drinkCounter = 0;
        this.standingCounter = 0;
        this.sittingCounter = 0;

        if (this.drinkCounter < 15 && this.standingCounter < 20 && this.sittingCounter < 20) {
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
    }
}
