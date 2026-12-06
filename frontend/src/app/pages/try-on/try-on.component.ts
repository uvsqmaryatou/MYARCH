import { AfterViewInit, Component, ElementRef, NgZone, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FaceLandmarker, FilesetResolver, NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import { forkJoin, Subscription } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { WardrobeItem } from '../../global/models/wardrobe-item.model';
import { SocketsService } from '../../global/services/sockets/sockets.service';

interface Point {
  x: number;
  y: number;
}

interface Lens {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

interface BagShape {
  x: number;
  y: number;
  width: number;
  height: number;
  strap: string;
}

interface MirrorItem {
  id: string;
  name: string;
  category: string;
  slot?: string;
  color: string;
  image: string;
  designer?: string;
  price?: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

type SpeechRecognitionResultLike = ArrayLike<SpeechRecognitionAlternativeLike>;

interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

interface SpeechRecognitionWindow extends Window {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface VoiceQuestion {
  prompt: string;
  onYes: () => void;
  onNo: () => void;
}

type OverlayKind = 'glasses' | 'top' | 'outerwear' | 'bottom' | 'dress' | 'shoes' | 'bag' | 'accessory';

const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';

@Component({
  selector: 'app-try-on',
  templateUrl: './try-on.component.html',
  styleUrls: ['./try-on.component.scss']
})
export class TryOnComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('cameraVideo') private cameraVideo?: ElementRef<HTMLVideoElement>;

  itemName = '';
  itemId = '';
  itemCategory = '';
  itemColor = '';
  itemImage = '';
  selectedItems: MirrorItem[] = [];
  autoStart = false;
  cameraActive = false;
  cameraStarting = false;
  faceDetected = false;
  bodyDetected = false;
  saved = false;
  private likedItemIds = new Set<string>();
  voiceSupported = false;
  voiceListening = false;
  voiceStatus = 'Voice control is off.';
  mirrorConnected = false;
  voiceQuestion: string | null = null;
  lastVoiceCommand = '';
  statusMessage = 'Allow camera access to start your try-on.';
  errorMessage = '';
  faceLandmarks: NormalizedLandmark[] = [];
  poseLandmarks: NormalizedLandmark[] = [];
  videoWidth = 1280;
  videoHeight = 720;

  private mediaStream: MediaStream | null = null;
  private cameraStopRequested = false;
  private faceLandmarker: FaceLandmarker | null = null;
  private poseLandmarker: PoseLandmarker | null = null;
  private animationFrame = 0;
  private lastVideoTime = -1;
  private lastDetectionTime = 0;
  private destroyed = false;
  private querySubscription?: Subscription;
  private speechRecognition: SpeechRecognitionLike | null = null;
  private initialVoiceCommand = '';
  private pendingVoiceQuestion: VoiceQuestion | null = null;
  private archiveItems: WardrobeItem[] = [];
  private savedLookKeys = new Set<string>();
  private suggestionItems: WardrobeItem[] = [];
  private suggestionIndex = -1;

  constructor(
    private route: ActivatedRoute,
    private zone: NgZone,
    private http: HttpClient,
    private sockets: SocketsService
  ) {}

  ngOnInit(): void {
    this.migrateLegacyArchive();
    this.querySubscription = this.route.queryParamMap.subscribe(params => {
      this.itemName = params.get('name') ?? '';
      this.itemId = params.get('id') ?? '';
      this.itemCategory = params.get('category') ?? '';
      this.itemColor = params.get('color') ?? '';
      this.itemImage = params.get('image') ?? '';
      this.autoStart = params.get('autostart') === '1';
      this.initialVoiceCommand = params.get('voice') ?? '';
      this.selectedItems = this.itemName
        ? [{
            id: this.itemId,
            name: this.itemName,
            category: this.itemCategory,
            color: this.itemColor,
            image: this.itemImage
          }]
        : [];
      this.refreshSavedState();
    });
    this.voiceSupported = this.getSpeechRecognitionConstructor() !== null;
    if (!this.voiceSupported) {
      this.voiceStatus = 'Voice recognition is not supported in this browser. Try Chrome or Edge.';
    }
    this.refreshArchiveItems();
    this.sockets.subscribe('mirror:state', (state: any) => {
      this.zone.run(() => { this.mirrorConnected = true; });
      if (!state || state.source !== 'mobile' || !Array.isArray(state.selectedItems)) return;
      this.zone.run(() => {
        this.selectedItems = state.selectedItems;
        this.statusMessage = 'Your look has been updated from your phone.';
        const current = this.selectedItems[this.selectedItems.length - 1];
        if (current) this.setCurrentItem(current);
        else this.clearCurrentItem();
        if (state.cameraRequested === false && !state.launch) {
          this.stopCamera();
          this.statusMessage = 'Mirror stopped from your phone.';
          return;
        }
        if ((state.cameraRequested || state.launch) && !this.cameraActive && !this.cameraStarting) void this.startCamera();
      });
    });
    this.sockets.subscribe('mirror:command', (command: any) => {
      if (typeof command?.text === 'string') this.zone.run(() => this.handleVoiceCommand(command.text));
      if (command?.action === 'launch') void this.zone.run(() => this.startCamera());
    });
    this.sockets.subscribe('archive:state', (state: any) => {
      this.zone.run(() => {
        this.savedLookKeys = new Set((state?.savedLooks || []).map((look: any) => look.key));
        this.refreshArchiveItems();
        this.refreshSavedState();
      });
    });
    this.sockets.subscribe('disconnect', () => this.zone.run(() => { this.mirrorConnected = false; }));
    this.sockets.subscribe('connect', () => this.zone.run(() => { this.mirrorConnected = true; }));
    this.sockets.publish('mirror:join', {});
  }

  ngAfterViewInit(): void {
    if (this.autoStart) {
      void this.startCamera();
    }
    if (this.initialVoiceCommand) {
      const command = this.initialVoiceCommand;
      this.initialVoiceCommand = '';
      window.setTimeout(() => this.zone.run(() => this.handleVoiceCommand(command)), 0);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.querySubscription?.unsubscribe();
    if (this.voiceListening) {
      this.speechRecognition?.stop();
    }
    window.speechSynthesis?.cancel();
    this.stopCamera();
    this.faceLandmarker?.close();
    this.poseLandmarker?.close();
  }

  overlayKindForItem(item: MirrorItem): OverlayKind {
    const name = item.name.toLowerCase();
    if (item.slot === 'glasses' || /glass|frame|sunglass|eyewear/.test(name)) {
      return 'glasses';
    }
    if (item.slot === 'lower' || /trouser|pants|jeans|skirt/.test(name)) return 'bottom';
    if (item.slot === 'outerwear' || /coat|jacket|outerwear/.test(name)) return 'outerwear';
    if (item.slot === 'dress' || /dress|gown/.test(name)) return 'dress';
    if (item.slot === 'shoes') return 'shoes';
    if (item.slot === 'bag') return 'bag';
    if (item.slot === 'accessory') return 'accessory';

    switch (item.category.toLowerCase()) {
      case 'clothing':
        return 'top';
      case 'shoes':
        return 'shoes';
      case 'bags':
        return 'bag';
      default:
        return 'accessory';
    }
  }

  private overlaySlotFor(item: MirrorItem): string {
    if (item.slot) return item.slot;
    const kind = this.overlayKindForItem(item);
    return kind;
  }

  get overlayItems(): MirrorItem[] {
    const priority: Record<OverlayKind, number> = {
      top: 0,
      outerwear: 1,
      bottom: 2,
      dress: 0,
      shoes: 3,
      bag: 4,
      accessory: 5,
      glasses: 6
    };
    return [...this.selectedItems].sort((left, right) =>
      priority[this.overlayKindForItem(left)] - priority[this.overlayKindForItem(right)]
    );
  }

  trackMirrorItem(_index: number, item: MirrorItem): string {
    return item.id;
  }

  isLiked(itemId: string): boolean {
    return this.likedItemIds.has(String(itemId));
  }

  toggleItemLike(item: MirrorItem): void {
    if (!item.id) {
      this.statusMessage = 'This piece cannot be added to your archive yet.';
      return;
    }
    const userId = localStorage.getItem('the-archive-user-id') || 'default';
    const active = !this.isLiked(item.id);
    this.http.post<any>(`${environment.host}/api/archive/state/${encodeURIComponent(userId)}/likes/${encodeURIComponent(item.id)}`, { active })
      .subscribe({
        next: state => this.zone.run(() => {
          this.likedItemIds = new Set((state?.likedIds || []).map((id: unknown) => String(id)));
          this.sockets.publish('archive:state:update', { userId, state });
          this.statusMessage = active ? `${item.name} added to your archive.` : `${item.name} removed from your liked archive.`;
          this.voiceStatus = active ? `${item.name} added to your archive.` : `${item.name} removed from your archive.`;
        }),
        error: () => this.zone.run(() => {
          this.statusMessage = `Could not update ${item.name} in your archive.`;
        })
      });
  }

  removeLookItem(item: MirrorItem): void {
    this.removeItemFromLook(String(item.id));
    this.statusMessage = `Removed ${item.name} from your look.`;
    this.voiceStatus = `Removed ${item.name} from your look.`;
  }

  get viewBox(): string {
    return `0 0 ${this.videoWidth} ${this.videoHeight}`;
  }

  overlayColorFor(itemColor: string): string {
    const color = itemColor.toLowerCase();
    if (/ivory|white|cream/.test(color)) {
      return '#e8e1d5';
    }
    if (/olive|green|pistachio/.test(color)) {
      return '#687452';
    }
    if (/navy|midnight|blue/.test(color)) {
      return '#35445d';
    }
    if (/black|brown|espresso/.test(color)) {
      return '#483b35';
    }
    return '#a77d68';
  }

  get leftLens(): Lens | null {
    return this.createLens(33, 133);
  }

  get rightLens(): Lens | null {
    return this.createLens(362, 263);
  }

  get glassesBridge(): string {
    const innerLeft = this.facePoint(133);
    const innerRight = this.facePoint(362);
    if (!innerLeft || !innerRight) {
      return '';
    }
    return `M ${innerLeft.x} ${innerLeft.y} Q ${(innerLeft.x + innerRight.x) / 2} ${Math.min(innerLeft.y, innerRight.y) - 5} ${innerRight.x} ${innerRight.y}`;
  }

  get upperBodyPolygon(): string {
    const leftShoulder = this.posePoint(11);
    const rightShoulder = this.posePoint(12);
    const leftHip = this.posePoint(23);
    const rightHip = this.posePoint(24);
    if (!leftShoulder || !rightShoulder || !leftHip || !rightHip) {
      return '';
    }

    const leftElbow = this.posePoint(13);
    const rightElbow = this.posePoint(14);
    const bodyWidth = Math.abs(rightShoulder.x - leftShoulder.x);
    const leftSleeve = leftElbow ?? { x: leftShoulder.x - bodyWidth * 0.12, y: leftShoulder.y + bodyWidth * 0.28 };
    const rightSleeve = rightElbow ?? { x: rightShoulder.x + bodyWidth * 0.12, y: rightShoulder.y + bodyWidth * 0.28 };
    return this.asPoints([
      leftShoulder,
      leftSleeve,
      { x: leftHip.x, y: leftHip.y + bodyWidth * 0.08 },
      { x: rightHip.x, y: rightHip.y + bodyWidth * 0.08 },
      rightSleeve,
      rightShoulder
    ]);
  }

  get outerwearPolygon(): string {
    const leftShoulder = this.posePoint(11);
    const rightShoulder = this.posePoint(12);
    const leftHip = this.posePoint(23);
    const rightHip = this.posePoint(24);
    if (!leftShoulder || !rightShoulder || !leftHip || !rightHip) return '';
    const width = Math.abs(rightShoulder.x - leftShoulder.x);
    const leftElbow = this.posePoint(13) ?? { x: leftShoulder.x - width * .16, y: leftShoulder.y + width * .3 };
    const rightElbow = this.posePoint(14) ?? { x: rightShoulder.x + width * .16, y: rightShoulder.y + width * .3 };
    return this.asPoints([
      { x: leftShoulder.x - width * .08, y: leftShoulder.y }, leftElbow,
      { x: leftHip.x - width * .1, y: leftHip.y + width * .08 },
      { x: rightHip.x + width * .1, y: rightHip.y + width * .08 }, rightElbow,
      { x: rightShoulder.x + width * .08, y: rightShoulder.y }
    ]);
  }

  get dressPolygon(): string {
    const shoulderLeft = this.posePoint(11);
    const shoulderRight = this.posePoint(12);
    const hipLeft = this.posePoint(23);
    const hipRight = this.posePoint(24);
    const kneeLeft = this.posePoint(25);
    const kneeRight = this.posePoint(26);
    if (!shoulderLeft || !shoulderRight || !hipLeft || !hipRight || !kneeLeft || !kneeRight) {
      return '';
    }

    const width = Math.abs(shoulderRight.x - shoulderLeft.x);
    return this.asPoints([
      shoulderLeft,
      shoulderRight,
      { x: hipRight.x + width * 0.12, y: hipRight.y },
      { x: kneeRight.x + width * 0.2, y: kneeRight.y },
      { x: kneeLeft.x - width * 0.2, y: kneeLeft.y },
      { x: hipLeft.x - width * 0.12, y: hipLeft.y }
    ]);
  }

  get lowerBodyPolygon(): string {
    const hipLeft = this.posePoint(23);
    const hipRight = this.posePoint(24);
    const kneeLeft = this.posePoint(25);
    const kneeRight = this.posePoint(26);
    const ankleLeft = this.posePoint(27) ?? this.posePoint(29);
    const ankleRight = this.posePoint(28) ?? this.posePoint(30);
    if (!hipLeft || !hipRight || !kneeLeft || !kneeRight || !ankleLeft || !ankleRight) return '';
    const width = Math.abs(hipRight.x - hipLeft.x);
    return this.asPoints([
      { x: hipLeft.x - width * 0.06, y: hipLeft.y },
      { x: kneeLeft.x - width * 0.16, y: kneeLeft.y },
      { x: ankleLeft.x - width * 0.1, y: ankleLeft.y },
      { x: ankleRight.x + width * 0.1, y: ankleRight.y },
      { x: kneeRight.x + width * 0.16, y: kneeRight.y },
      { x: hipRight.x + width * 0.06, y: hipRight.y }
    ]);
  }

  get leftShoe(): Point | null {
    return this.posePoint(31) ?? this.posePoint(29) ?? this.posePoint(27);
  }

  get rightShoe(): Point | null {
    return this.posePoint(32) ?? this.posePoint(30) ?? this.posePoint(28);
  }

  get bagShape(): BagShape | null {
    const shoulder = this.posePoint(12);
    const hip = this.posePoint(24);
    const otherShoulder = this.posePoint(11);
    if (!shoulder || !hip || !otherShoulder) {
      return null;
    }

    const width = Math.max(55, Math.abs(shoulder.x - otherShoulder.x) * 0.38);
    const height = width * 0.78;
    const x = hip.x + width * 0.25;
    const y = hip.y - height * 0.35;
    return {
      x,
      y,
      width,
      height,
      strap: `M ${shoulder.x} ${shoulder.y} Q ${x + width * 0.1} ${shoulder.y + height * 0.15} ${x + width * 0.5} ${y}`
    };
  }

  get necklacePath(): string {
    const leftShoulder = this.posePoint(11);
    const rightShoulder = this.posePoint(12);
    if (!leftShoulder || !rightShoulder) {
      return '';
    }

    const centerX = (leftShoulder.x + rightShoulder.x) / 2;
    const centerY = (leftShoulder.y + rightShoulder.y) / 2;
    const drop = Math.abs(rightShoulder.x - leftShoulder.x) * 0.22;
    return `M ${leftShoulder.x + 10} ${leftShoulder.y + 8} Q ${centerX} ${centerY + drop} ${rightShoulder.x - 10} ${rightShoulder.y + 8}`;
  }

  get necklacePendant(): Point | null {
    const leftShoulder = this.posePoint(11);
    const rightShoulder = this.posePoint(12);
    if (!leftShoulder || !rightShoulder) {
      return null;
    }

    return {
      x: (leftShoulder.x + rightShoulder.x) / 2,
      y: (leftShoulder.y + rightShoulder.y) / 2 + Math.abs(rightShoulder.x - leftShoulder.x) * 0.22
    };
  }

  get savedArchiveItems(): WardrobeItem[] {
    return this.archiveItems.filter(item => item.saved);
  }

  get recommendedArchiveItems(): WardrobeItem[] {
    return [...this.archiveItems]
      .sort((left, right) => Number(right.saved) - Number(left.saved))
      .slice(0, 5);
  }

  private get lookKey(): string {
    return `look-${this.selectedItems.map(item => item.id).sort().join('-')}`.toLowerCase();
  }

  isArchiveItemSelected(item: WardrobeItem): boolean {
    return this.selectedItems.some(selected => selected.id === String(item.id));
  }

  selectArchiveItem(item: WardrobeItem): void {
    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    this.suggestionItems = [];
    this.suggestionIndex = -1;
    if (this.isArchiveItemSelected(item)) {
      this.removeItemFromLook(String(item.id));
      this.statusMessage = `Removed ${item.name} from your look.`;
      this.voiceStatus = `Removed ${item.name} from the mirror.`;
      this.publishMirrorState();
      return;
    }

    this.selectItem(item);
    this.statusMessage = this.cameraActive
      ? `Trying on ${item.name}.`
      : `Added ${item.name}. Enable the camera or say “turn on camera” to try it on.`;
    this.voiceStatus = `Added ${item.name} to your look.`;
    this.publishMirrorState();
    if (!this.cameraActive && !this.cameraStarting) void this.startCamera();
  }

  async startCamera(): Promise<void> {
    if (this.cameraStarting) {
      return;
    }

    this.cameraStarting = true;
    this.cameraStopRequested = false;
    this.errorMessage = '';
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('This page must be open on HTTPS or localhost to access the webcam.');
      }

      if (!this.mediaStream) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: 'user',
            width: { ideal: 1280 },
            height: { ideal: 720 }
          }
        });
        if (this.destroyed || this.cameraStopRequested) {
          stream.getTracks().forEach(track => track.stop());
          this.cameraStarting = false;
          return;
        }
        this.mediaStream = stream;
      }

      const video = this.cameraVideo?.nativeElement;
      if (!video) {
        throw new Error('The video area is not ready yet. Reload the page and try again.');
      }

      video.srcObject = this.mediaStream;
      await video.play();
      await this.waitForVideoSize(video);
      if (this.destroyed || this.cameraStopRequested) {
        this.cameraStarting = false;
        return;
      }
      this.videoWidth = video.videoWidth;
      this.videoHeight = video.videoHeight;
      this.cameraActive = true;
      this.publishMirrorState(true);
      this.statusMessage = 'Loading face and body tracking…';
      await this.initializeLandmarkers();
      if (this.destroyed || this.cameraStopRequested) {
        this.faceLandmarker?.close();
        this.poseLandmarker?.close();
        this.faceLandmarker = null;
        this.poseLandmarker = null;
        this.cameraStarting = false;
        return;
      }
      this.statusMessage = this.selectedItems.length > 0
        ? 'Face the camera; the try-on follows your movements.'
        : 'Choose an item from your archive to preview it.';
      if (this.voiceListening) {
        this.voiceStatus = 'Camera is on.';
      }
      this.cameraStarting = false;
      this.zone.runOutsideAngular(() => this.detectFrame());
    } catch (error) {
      this.cameraStarting = false;
      this.errorMessage = this.describeCameraError(error);
      this.statusMessage = 'The camera could not start.';
      if (this.voiceListening) {
        this.voiceStatus = this.errorMessage;
        this.speak(this.voiceStatus);
      }
    }
  }

  stopCamera(): void {
    this.cameraStopRequested = true;
    this.cameraStarting = false;
    this.cameraActive = false;
    if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = 0;
    }
    this.mediaStream?.getTracks().forEach(track => track.stop());
    this.mediaStream = null;
    const video = this.cameraVideo?.nativeElement;
    if (video) {
      video.srcObject = null;
    }
    this.faceLandmarks = [];
    this.poseLandmarks = [];
    this.faceDetected = false;
    this.bodyDetected = false;
    this.statusMessage = 'Camera stopped.';
    this.publishMirrorState(false);
  }

  toggleVoiceControl(): void {
    if (!this.voiceSupported) {
      this.voiceStatus = 'Voice recognition is not supported in this browser. Try Chrome or Edge.';
      return;
    }

    if (this.voiceListening) {
      this.stopVoiceControl();
      return;
    }

    if (!this.speechRecognition) {
      this.speechRecognition = this.createSpeechRecognition();
    }
    if (!this.speechRecognition) {
      this.voiceSupported = false;
      this.voiceStatus = 'Voice recognition is not supported in this browser. Try Chrome or Edge.';
      return;
    }

    try {
      this.speechRecognition.start();
      this.voiceListening = true;
      this.voiceStatus = 'Listening. Try “turn on camera” or “suggest green T-shirts”.';
    } catch (error) {
      this.voiceStatus = `Could not start voice recognition: ${this.describeError(error)}`;
    }
  }

  saveLook(): void {
    if (this.selectedItems.length === 0 || !this.itemImage) {
      this.statusMessage = 'Open an item from your archive before saving a look.';
      return;
    }

    this.sockets.publish('archive:save-look', {
      userId: localStorage.getItem('the-archive-user-id') || 'default',
      itemIds: this.selectedItems.map(item => item.id)
    });
    this.saved = true;
    this.statusMessage = 'Look saved to your archive.';
  }

  resetLook(): void {
    this.selectedItems = [];
    this.clearCurrentItem();
    this.publishMirrorState(false);
    this.statusMessage = 'Select a look on your phone to begin.';
  }

  private async initializeLandmarkers(): Promise<void> {
    const vision = await FilesetResolver.forVisionTasks(WASM_URL);
    try {
      this.faceLandmarker = await this.createFaceLandmarker(vision, 'GPU');
      this.poseLandmarker = await this.createPoseLandmarker(vision, 'GPU');
    } catch (gpuError) {
      this.faceLandmarker?.close();
      this.poseLandmarker?.close();
      this.faceLandmarker = null;
      this.poseLandmarker = null;
      this.statusMessage = 'Hardware acceleration is unavailable; switching to compatibility mode.';
      try {
        this.faceLandmarker = await this.createFaceLandmarker(vision, 'CPU');
        this.poseLandmarker = await this.createPoseLandmarker(vision, 'CPU');
      } catch (cpuError) {
        throw new Error(`Tracking failed (GPU: ${this.describeError(gpuError)}; CPU: ${this.describeError(cpuError)}).`);
      }
    }
  }

  private getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
    const speechWindow = window as SpeechRecognitionWindow;
    return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
  }

  private createSpeechRecognition(): SpeechRecognitionLike | null {
    const Recognition = this.getSpeechRecognitionConstructor();
    if (!Recognition) {
      return null;
    }

    const recognition = new Recognition();
    recognition.lang = navigator.language.toLowerCase().startsWith('fr') ? 'fr-FR' : 'en-US';
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = event => {
      const result = event.results[event.results.length - 1];
      const transcript = result?.[0]?.transcript.trim();
      if (transcript) {
        this.zone.run(() => this.handleVoiceCommand(transcript));
      }
    };
    recognition.onerror = event => {
      this.zone.run(() => {
        this.voiceListening = false;
        this.voiceStatus = this.describeVoiceError(event.error);
      });
    };
    recognition.onend = () => {
      this.zone.run(() => {
        this.voiceListening = false;
        if (this.voiceStatus.startsWith('Listening.')) {
          this.voiceStatus = 'Voice control stopped.';
        }
      });
    };
    return recognition;
  }

  private stopVoiceControl(): void {
    if (this.voiceListening) {
      this.speechRecognition?.stop();
    }
    this.voiceListening = false;
    this.voiceStatus = 'Voice control stopped.';
    window.speechSynthesis?.cancel();
  }

  private handleVoiceCommand(transcript: string): void {
    this.lastVoiceCommand = transcript;
    const command = this.toEnglishVoiceCommand(this.normalizeVoiceText(transcript));

    if (this.pendingVoiceQuestion && this.isYes(command)) {
      this.answerVoiceQuestion(true);
      return;
    }
    if (this.pendingVoiceQuestion && this.isNo(command)) {
      this.answerVoiceQuestion(false);
      return;
    }

    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;

    if (/\b(?:start|turn on|enable|activate)\b.*\b(?:camera|webcam|mirror)\b/.test(command)
      || /\b(?:camera|webcam)\s+(?:on|start)\b/.test(command)) {
      this.voiceStatus = 'Starting the camera. Your browser will ask you to allow camera access.';
      this.speak(this.voiceStatus);
      void this.startCamera();
      return;
    }

    if (/\b(?:stop|turn off|disable)\b.*\b(?:camera|webcam|mirror)\b/.test(command)
      || /\b(?:camera|webcam)\s+(?:off|stop)\b/.test(command)) {
      this.stopCamera();
      this.voiceStatus = 'Camera stopped.';
      this.speak(this.voiceStatus);
      return;
    }

    if (this.handleVoiceItemCommand(command)) {
      return;
    }

    if (/\b(?:save|keep)\s+(?:this|the)\s+(?:look|outfit)\b/.test(command)) {
      if (!this.itemName || !this.itemImage) {
        this.voiceStatus = 'Choose an item before saving a look.';
        this.speak(this.voiceStatus);
        return;
      }
      this.askVoiceQuestion(
        'Would you like me to save this look? Say yes or no.',
        () => {
          this.errorMessage = '';
          this.saveLook();
          this.voiceStatus = this.errorMessage || this.statusMessage;
          this.speak(this.voiceStatus);
        },
        () => {
          this.voiceStatus = 'Okay, I will not save this look.';
          this.speak(this.voiceStatus);
        }
      );
      return;
    }

    const query = this.extractArchiveQuery(command);
    if (query) {
      this.askVoiceQuestion(
        `I heard “${query}”. Is that right? Say yes or no.`,
        () => this.searchArchive(query),
        () => {
          this.voiceStatus = 'Okay. Tell me what you would like to find instead.';
          this.speak(this.voiceStatus);
        }
      );
      return;
    }

    if (this.isYes(command) || this.isNo(command)) {
      this.voiceStatus = 'There is no question waiting for a yes or no answer.';
      this.speak(this.voiceStatus);
      return;
    }

    this.voiceStatus = `I heard “${transcript}”, but I do not recognize that command. Try “turn on camera” or “suggest green T-shirts”.`;
    this.speak(this.voiceStatus);
  }

  private handleVoiceItemCommand(command: string): boolean {
    const match = command.match(/^(?:please\s+)?(add|include|put on|try on|remove|take off|delete)\s+(.+)$/);
    if (!match) {
      return false;
    }

    const action = /^(?:remove|take off|delete)$/.test(match[1]) ? 'remove' : 'add';
    const query = match[2]
      .replace(/\s+(?:to|from)\s+(?:(?:my|the)\s+)?(?:look|outfit)$/, '')
      .trim();

    if (!this.refreshArchiveItems()) {
      this.speak(this.voiceStatus);
      return true;
    }

    const terms = this.getSearchTerms(query);
    const matches = terms.length === 0
      ? []
      : this.archiveItems.filter(item => item.saved && this.matchesArchiveItem(item, terms));

    if (matches.length === 0) {
      this.voiceStatus = `I could not find a saved item matching “${query}”. Say add or remove, followed by the item name.`;
      this.speak(this.voiceStatus);
      return true;
    }

    if (matches.length > 1) {
      const itemNames = matches.map(item => item.name).join(', ');
      this.voiceStatus = `I found several matching items: ${itemNames}. Please say the full item name.`;
      this.speak(this.voiceStatus);
      return true;
    }

    const item = matches[0];
    const itemId = String(item.id);
    if (action === 'add') {
      if (this.isArchiveItemSelected(item)) {
        this.voiceStatus = `${item.name} is already in your look.`;
      } else {
        this.selectItem(item);
        this.statusMessage = this.cameraActive
          ? `Trying on ${item.name}.`
          : `Added ${item.name}. Enable the camera or say “turn on camera” to try it on.`;
        this.voiceStatus = `Added ${item.name} to your look.`;
      }
    } else if (this.isArchiveItemSelected(item)) {
      this.removeItemFromLook(itemId);
      this.statusMessage = `Removed ${item.name} from your look.`;
      this.voiceStatus = `Removed ${item.name} from your look.`;
    } else {
      this.voiceStatus = `${item.name} is not in your current look.`;
    }

    this.speak(this.voiceStatus);
    return true;
  }

  private answerVoiceQuestion(yes: boolean): void {
    const question = this.pendingVoiceQuestion;
    if (!question) {
      return;
    }

    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    (yes ? question.onYes : question.onNo)();
  }

  private askVoiceQuestion(prompt: string, onYes: () => void, onNo: () => void): void {
    this.pendingVoiceQuestion = { prompt, onYes, onNo };
    this.voiceQuestion = prompt;
    this.voiceStatus = 'Waiting for your answer. Say yes or no.';
    this.speak(prompt);
  }

  private searchArchive(query: string): void {
    if (!this.refreshArchiveItems()) {
      this.speak(this.voiceStatus);
      return;
    }

    const terms = this.getSearchTerms(query);
    if (terms.length === 0) {
      this.voiceStatus = 'Tell me a colour or item type to search for.';
      this.speak(this.voiceStatus);
      return;
    }

    this.suggestionItems = this.archiveItems.filter(item =>
      item.saved && this.matchesArchiveItem(item, terms)
    );
    this.suggestionIndex = -1;

    if (this.suggestionItems.length === 0) {
      this.suggestionIndex = -1;
      this.voiceStatus = `I could not find saved archive items matching “${query}”. Try another colour or item type.`;
      this.speak(this.voiceStatus);
      return;
    }

    this.showSuggestion(0);
  }

  private showSuggestion(index: number): void {
    const item = this.suggestionItems[index];
    if (!item) {
      this.suggestionIndex = -1;
      this.suggestionItems = [];
      this.voiceStatus = 'There are no more matching items in your archive. Try another search.';
      this.speak(this.voiceStatus);
      return;
    }

    this.suggestionIndex = index;
    this.selectItem(item);
    this.askVoiceQuestion(
      `I found ${item.name} in your archive. Would you like to try it on? Say yes or no.`,
      () => {
        this.voiceStatus = `Keeping ${item.name} as your current suggestion.`;
        this.speak(this.voiceStatus);
        if (!this.cameraActive) {
          void this.startCamera();
        }
      },
      () => {
        this.removeItemFromLook(String(item.id));
        this.showSuggestion(index + 1);
      }
    );
  }

  private selectItem(item: WardrobeItem): void {
    const mirrorItem: MirrorItem = {
      id: String(item.id),
      name: item.name,
      category: item.category,
      slot: item.slot,
      color: item.color,
      image: item.image,
      designer: item.designer,
      price: item.price
    };
    const slot = this.overlaySlotFor(mirrorItem);
    this.selectedItems = [
      ...this.selectedItems.filter(selected => this.overlaySlotFor(selected) !== slot),
      mirrorItem
    ];
    this.setCurrentItem(mirrorItem);
    this.publishMirrorState();
  }

  private setCurrentItem(item: MirrorItem): void {
    this.itemId = item.id;
    this.itemName = item.name;
    this.itemCategory = item.category;
    this.itemColor = item.color;
    this.itemImage = item.image;
    this.refreshSavedState();
  }

  private removeItemFromLook(id: string): void {
    this.selectedItems = this.selectedItems.filter(item => item.id !== id);
    if (this.itemId === id) {
      const currentItem = this.selectedItems[this.selectedItems.length - 1];
      if (currentItem) {
        this.setCurrentItem(currentItem);
      } else {
        this.clearCurrentItem();
      }
      this.publishMirrorState();
      return;
    }
    this.refreshSavedState();
    this.publishMirrorState();
  }

  private publishMirrorState(cameraRequested = this.cameraActive): void {
    this.sockets.publish('mirror:state:update', {
      source: 'desktop',
      selectedItems: this.selectedItems,
      cameraRequested,
      launch: false
    });
  }

  private clearCurrentItem(): void {
    this.itemId = '';
    this.itemName = '';
    this.itemCategory = '';
    this.itemColor = '';
    this.itemImage = '';
    this.refreshSavedState();
  }

  private refreshArchiveItems(): boolean {
    const userId = localStorage.getItem('the-archive-user-id') || 'default';
    forkJoin([
      this.http.get<any[]>(`${environment.host}/api/archive/content?type=garment`),
      this.http.get<any>(`${environment.host}/api/archive/state/${encodeURIComponent(userId)}`)
    ]).subscribe({
      next: ([entries, state]) => this.zone.run(() => {
        this.savedLookKeys = new Set((state?.savedLooks || []).map((look: any) => look.key));
        this.likedItemIds = new Set((state?.likedIds || []).map((id: unknown) => String(id)));
        const sharedIds = new Set([...(state?.savedItemIds || []), ...(state?.wardrobeItemIds || [])]);
        this.archiveItems = entries.map((item: any) => ({
          id: String(item.id), name: item.name, designer: item.designer || '', slot: item.slot,
          category: item.category || 'Accessories', color: item.color || '', price: item.price || '',
          image: item.image?.startsWith('/') ? `${environment.host}${item.image}` : item.image,
          saved: sharedIds.has(String(item.id))
        }));
      }),
      error: () => this.zone.run(() => { this.archiveItems = []; this.voiceStatus = 'Shared archive is unavailable. Check the backend connection.'; })
    });
    return true;
  }

  private migrateLegacyArchive(): void {
    const wardrobeKey = 'the-archive.wardrobe-items.v1';
    const looksKey = 'the-archive.saved-looks.v1';
    try {
      const rawItems = localStorage.getItem(wardrobeKey);
      const rawLooks = localStorage.getItem(looksKey);
      if (!rawItems && !rawLooks) return;
      const wardrobeItems = rawItems ? JSON.parse(rawItems) : [];
      const savedLooks = rawLooks ? JSON.parse(rawLooks) : [];
      if (!Array.isArray(wardrobeItems) || !Array.isArray(savedLooks)) throw new Error('Legacy archive data is invalid.');
      const userId = localStorage.getItem('the-archive-user-id') || 'default';
      this.http.post(`${environment.host}/api/archive/state/${encodeURIComponent(userId)}/migrate`, { wardrobeItems, savedLooks })
        .subscribe({
          next: () => { localStorage.removeItem(wardrobeKey); localStorage.removeItem(looksKey); this.refreshArchiveItems(); },
          error: () => { this.voiceStatus = 'Could not move this browser archive to the shared database.'; }
        });
    } catch (error) {
      this.voiceStatus = `Local archive could not be migrated: ${this.describeError(error)}`;
    }
  }

  private extractArchiveQuery(command: string): string {
    const match = command.match(
      /\b(?:suggest|recommend|find|show)(?:\s+me)?\s+(.+)|\b(?:search|look)\s+(?:(?:through\s+)?(?:(?:my|the)\s+)?archive\s+)?for\s+(.+)/
    );
    return (match?.[1] ?? match?.[2] ?? '').trim();
  }

  private getSearchTerms(query: string): string[] {
    const stopWords = new Set(['a', 'an', 'and', 'for', 'in', 'me', 'my', 'of', 'please', 'some', 'the', 'to']);
    return this.normalizeArchiveText(query)
      .split(' ')
      .filter(term => term.length > 1 && !stopWords.has(term));
  }

  private matchesArchiveItem(item: WardrobeItem, terms: string[]): boolean {
    const itemWords = new Set(this.normalizeArchiveText(
      `${item.name} ${item.designer} ${item.category} ${item.color}`
    ).split(' '));
    const alternatives: Record<string, string[]> = {
      blue: ['blue', 'navy', 'midnight'],
      brown: ['brown', 'espresso'],
      green: ['green', 'olive', 'pistachio'],
      shirt: ['shirt', 'tshirt', 'tee', 'top'],
      shoe: ['shoe', 'loafer', 'sneaker', 'boot'],
      tshirt: ['tshirt', 'shirt', 'tee', 'top'],
      white: ['white', 'ivory', 'cream']
    };

    return terms.every(term =>
      (alternatives[term] ?? [term]).some(alternative => itemWords.has(alternative))
    );
  }

  private normalizeArchiveText(value: string): string {
    return value.toLowerCase()
      .replace(/\bt[\s-]*shirts?\b/g, ' tshirt ')
      .replace(/\btees?\b/g, ' tshirt ')
      .replace(/\bshirts?\b/g, ' shirt ')
      .replace(/\bshoes\b/g, ' shoe ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  private normalizeVoiceText(value: string): string {
    return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.,!?;:]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  private toEnglishVoiceCommand(command: string): string {
    if (/^(oui|ouais|exactement|c est ca)$/.test(command)) return 'yes';
    if (/^(non|nan)$/.test(command)) return 'no';
    if (/\b(?:demarre|active|allume|lance)\b.*\b(?:camera|miroir)\b/.test(command)) return 'turn on camera';
    if (/\b(?:arrete|eteins|desactive|coupe)\b.*\b(?:camera|miroir)\b/.test(command)) return 'turn off camera';
    if (/\b(?:sauvegarde|enregistre)\b.*\b(?:look|tenue|ensemble)\b/.test(command)) return 'save this look';
    const add = command.match(/^(?:ajoute|ajouter|mets|met)\s+(.+?)(?:\s+(?:a|dans|sur)\s+(?:(?:mon|ma|le|la)\s+)?(?:look|tenue|ensemble|miroir))?$/);
    if (add) return `add ${add[1]}`;
    const remove = command.match(/^(?:enleve|retire|supprime)\s+(.+?)(?:\s+(?:de|du|dans)\s+(?:(?:mon|ma|le|la)\s+)?(?:look|tenue|ensemble|miroir))?$/);
    if (remove) return `remove ${remove[1]}`;
    const search = command.match(/^(?:cherche|trouve|montre)\s+(.+)$/);
    if (search) return `suggest ${search[1]}`;
    return command;
  }

  private isYes(command: string): boolean {
    return /^(yes|yeah|yep|correct|right|okay|ok|oui|ouais|exactement)\b/.test(command);
  }

  private isNo(command: string): boolean {
    return /^(no|nope|not really|incorrect|skip|non|nan)\b/.test(command);
  }

  private speak(message: string): void {
    if (typeof window.speechSynthesis === 'undefined') {
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = 'en-US';
    window.speechSynthesis.speak(utterance);
  }

  private describeVoiceError(error: string): string {
    if (error === 'not-allowed' || error === 'service-not-allowed') {
      return 'Microphone access was denied. Allow it in your browser settings, then try again.';
    }
    if (error === 'no-speech') {
      return 'No speech was detected. Try speaking again.';
    }
    if (error === 'audio-capture') {
      return 'No microphone was found on this device.';
    }
    return `Voice recognition error: ${error}.`;
  }

  private refreshSavedState(): void {
    if (this.selectedItems.length === 0) {
      this.saved = false;
      return;
    }

    this.saved = this.savedLookKeys.has(this.lookKey);
  }

  private createFaceLandmarker(vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>, delegate: 'GPU' | 'CPU'): Promise<FaceLandmarker> {
    return FaceLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numFaces: 1
    });
  }

  private createPoseLandmarker(vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>, delegate: 'GPU' | 'CPU'): Promise<PoseLandmarker> {
    return PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numPoses: 1
    });
  }

  private detectFrame = (): void => {
    if (!this.cameraActive || !this.mediaStream) {
      return;
    }

    const video = this.cameraVideo?.nativeElement;
    const now = performance.now();
    if (
      video
      && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
      && video.currentTime !== this.lastVideoTime
      && now - this.lastDetectionTime >= 80
      && this.faceLandmarker
      && this.poseLandmarker
    ) {
      this.lastVideoTime = video.currentTime;
      this.lastDetectionTime = now;
      try {
        const faceResult = this.faceLandmarker.detectForVideo(video, now);
        const poseResult = this.poseLandmarker.detectForVideo(video, now);
        const face = faceResult.faceLandmarks[0] ?? [];
        const pose = poseResult.landmarks[0] ?? [];
        this.zone.run(() => {
          this.faceLandmarks = face;
          this.poseLandmarks = pose;
          this.faceDetected = face.length > 0;
          this.bodyDetected = [11, 12, 23, 24].every(index => (pose[index]?.visibility ?? 0) > 0.35);
          this.statusMessage = this.detectionStatus;
        });
      } catch (error) {
        this.zone.run(() => {
          this.errorMessage = `Tracking stopped: ${this.describeError(error)}`;
          this.stopCamera();
        });
        return;
      }
    }

    this.animationFrame = requestAnimationFrame(this.detectFrame);
  };

  private get detectionStatus(): string {
    if (this.selectedItems.length === 0) {
      return 'Face and body tracking is live; choose an item to try on.';
    }
    const requiresFace = this.selectedItems.some(item => this.overlayKindForItem(item) === 'glasses');
    const requiresBody = this.selectedItems.some(item => this.overlayKindForItem(item) !== 'glasses');
    if (requiresFace && !this.faceDetected) {
      return 'Face not detected. Look at the camera and move a little closer.';
    }
    if (requiresBody && !this.bodyDetected) {
      return 'Body not detected. Step back so you are visible in the frame.';
    }
    return 'Try-on active · landmarks updating live.';
  }

  private createLens(firstIndex: number, secondIndex: number): Lens | null {
    const first = this.facePoint(firstIndex);
    const second = this.facePoint(secondIndex);
    if (!first || !second) {
      return null;
    }

    const eyeWidth = Math.hypot(second.x - first.x, second.y - first.y);
    return {
      cx: (first.x + second.x) / 2,
      cy: (first.y + second.y) / 2,
      rx: eyeWidth * 0.7,
      ry: eyeWidth * 0.49
    };
  }

  private facePoint(index: number): Point | null {
    const landmark = this.faceLandmarks[index];
    return landmark ? { x: landmark.x * this.videoWidth, y: landmark.y * this.videoHeight } : null;
  }

  private posePoint(index: number): Point | null {
    const landmark = this.poseLandmarks[index];
    if (!landmark || (landmark.visibility ?? 1) < 0.35) {
      return null;
    }
    return { x: landmark.x * this.videoWidth, y: landmark.y * this.videoHeight };
  }

  private asPoints(points: Point[]): string {
    return points.map(point => `${point.x},${point.y}`).join(' ');
  }

  private async waitForVideoSize(video: HTMLVideoElement): Promise<void> {
    if (video.videoWidth > 0 && video.videoHeight > 0) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      video.addEventListener('loadedmetadata', () => resolve(), { once: true });
      video.addEventListener('error', () => reject(new Error('The video stream could not be played.')), { once: true });
    });
  }

  private describeCameraError(error: unknown): string {
    if (error instanceof DOMException) {
      if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
        return 'Camera access was denied. Allow camera access in your browser settings, then try again.';
      }
      if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
        return 'No webcam was found on this device.';
      }
      if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
        return 'The webcam is already in use by another application.';
      }
    }
    return this.describeError(error);
  }

  private describeError(error: unknown): string {
    return error instanceof Error ? error.message : 'unknown error';
  }
}
