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

interface SwipeGestureTrack {
  startX: number;
  startY: number;
  lastX: number;
  startedAt: number;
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
  resultIndex: number;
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
const SWIPE_DISTANCE = 0.13;
const SWIPE_MAX_DURATION = 1600;
const SWIPE_COOLDOWN = 1400;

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
  private archiveItemIds = new Set<string>();
  voiceSupported = false;
  voiceListening = false;
  voiceStatus = 'Voice control starts when you enable the camera and microphone.';
  mirrorConnected = false;
  voiceQuestion: string | null = null;
  lastVoiceCommand = '';
  informationPanelOpen = true;
  archivePanelOpen = false;
  recommendationPanelOpen = false;
  recommendationPreviewItem: MirrorItem | null = null;
  gestureFeedback = '';
  gestureHandDetected = false;
  recommendationIndex = -1;
  statusMessage = 'Enable the camera and microphone to start your try-on.';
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
  private archiveRefreshSubscription?: Subscription;
  private speechRecognition: SpeechRecognitionLike | null = null;
  private voiceRestartTimer: number | null = null;
  private initialVoiceCommand = '';
  private pendingVoiceQuestion: VoiceQuestion | null = null;
  private pendingArchiveVoiceCommand: string | null = null;
  private pendingRecommendationQuery: string | null = null;
  private wakeWordExpiresAt = 0;
  private archiveItems: WardrobeItem[] = [];
  private archiveItemsLoaded = false;
  private confirmedArchiveItemIds = new Set<string>();
  private savedLookKeys = new Set<string>();
  private suggestionItems: WardrobeItem[] = [];
  private swipeGestureTracks = new Map<number, SwipeGestureTrack>();
  private lastRecommendationSwipeAt = 0;
  private archiveSwipeIndex = -1;
  private gestureFeedbackTimer: number | null = null;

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
      this.statusMessage = 'Allow camera access to start your try-on.';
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
    this.archiveRefreshSubscription?.unsubscribe();
    if (this.voiceListening) this.stopVoiceControl();
    if (this.voiceRestartTimer !== null) {
      window.clearTimeout(this.voiceRestartTimer);
      this.voiceRestartTimer = null;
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
    const preview = this.recommendationPanelOpen ? this.recommendationPreviewItem : null;
    const items = preview
      ? [
          ...this.selectedItems.filter(selected =>
            !this.previewReplacesSelectedItem(selected, preview)
          ),
          preview
        ]
      : this.selectedItems;
    return [...items].sort((left, right) =>
      priority[this.overlayKindForItem(left)] - priority[this.overlayKindForItem(right)]
    );
  }

  private previewReplacesSelectedItem(selected: MirrorItem, preview: MirrorItem): boolean {
    const selectedSlots = this.bodySlotsForItem(selected);
    return this.bodySlotsForItem(preview).some(slot => selectedSlots.includes(slot));
  }

  private bodySlotsForItem(item: MirrorItem): string[] {
    const kind = this.overlayKindForItem(item);
    switch (kind) {
      case 'top':
        return ['upper'];
      case 'bottom':
        return ['lower'];
      case 'dress':
        return ['upper', 'lower'];
      case 'outerwear':
        return ['outerwear'];
      default:
        return [kind];
    }
  }

  trackMirrorItem(_index: number, item: MirrorItem): string {
    return item.id;
  }

  isLiked(itemId: string): boolean {
    return this.likedItemIds.has(String(itemId));
  }

  isInArchive(itemId: string): boolean {
    return this.archiveItemIds.has(String(itemId));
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
          this.archiveItemIds = new Set([
            ...(state?.likedIds || []),
            ...(state?.savedItemIds || []),
            ...(state?.wardrobeItemIds || [])
          ].map((id: unknown) => String(id)));
          this.archiveItems = this.archiveItems.map(archiveItem => ({
            ...archiveItem,
            saved: this.archiveItemIds.has(String(archiveItem.id))
          }));
          this.sockets.publish('archive:state:update', { userId, state });
          this.statusMessage = active ? `${item.name} added to your archive.` : `${item.name} removed from your liked archive.`;
          this.voiceStatus = active ? `${item.name} added to your archive.` : `${item.name} removed from your archive.`;
        }),
        error: () => this.zone.run(() => {
          this.statusMessage = `Could not update ${item.name} in your archive.`;
        })
      });
  }

  get viewBox(): string {
    return `0 0 ${this.videoWidth} ${this.videoHeight}`;
  }

  overlayColorFor(itemColor: string): string {
    const color = itemColor.toLowerCase();
    if (/ivory|white|cream/.test(color)) {
      return '#e8e1d5';
    }
    if (/pistachio/.test(color)) {
      return '#b8cc59';
    }
    if (/sage/.test(color)) {
      return '#91a681';
    }
    if (/forest/.test(color)) {
      return '#275343';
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

  get myArchiveItems(): WardrobeItem[] {
    return this.archiveItems.filter(item => this.archiveItemIds.has(String(item.id)));
  }

  get recommendedArchiveItems(): WardrobeItem[] {
    return this.suggestionItems.slice(0, 4);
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
    const archiveIndex = this.myArchiveItems.findIndex(
      archiveItem => String(archiveItem.id) === String(item.id)
    );
    if (archiveIndex >= 0) {
      this.archiveSwipeIndex = archiveIndex;
    }
    this.suggestionItems = this.suggestionItems.filter(
      suggestion => String(suggestion.id) !== String(item.id)
    );
    const recommendationIndex = this.recommendedArchiveItems.findIndex(
      recommendation => String(recommendation.id) === String(item.id)
    );
    if (recommendationIndex >= 0) {
      this.recommendationIndex = recommendationIndex;
    }
    if (this.isArchiveItemSelected(item)) {
      this.confirmedArchiveItemIds.delete(String(item.id));
      this.removeItemFromLook(String(item.id));
      this.statusMessage = `Removed ${item.name} from your look.`;
      this.voiceStatus = `Removed ${item.name} from the mirror.`;
      this.publishMirrorState();
      return;
    }

    this.selectItem(item);
    if (archiveIndex >= 0) {
      this.confirmedArchiveItemIds.add(String(item.id));
    }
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
          audio: this.voiceSupported,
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
        if (this.voiceSupported) {
          // SpeechRecognition captures audio separately; this track only obtains microphone permission.
          stream.getAudioTracks().forEach(track => track.stop());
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
      this.startVoiceControl();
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
        this.voiceStatus = 'Listening in English. Start each command with “mirror”.';
      }
      this.cameraStarting = false;
      this.zone.runOutsideAngular(() => this.detectFrame());
    } catch (error) {
      this.cameraStarting = false;
      this.errorMessage = this.describeCameraError(error);
      this.statusMessage = 'The camera could not start.';
      if (this.voiceSupported) {
        this.voiceStatus = this.errorMessage;
        if (this.voiceListening) this.speak(this.voiceStatus);
      }
    }
  }

  stopCamera(): void {
    if (this.voiceListening) this.stopVoiceControl();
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
    this.swipeGestureTracks.clear();
    this.lastRecommendationSwipeAt = 0;
    this.gestureHandDetected = false;
    this.faceDetected = false;
    this.bodyDetected = false;
    if (this.gestureFeedbackTimer !== null) {
      window.clearTimeout(this.gestureFeedbackTimer);
      this.gestureFeedbackTimer = null;
    }
    this.gestureFeedback = '';
    this.statusMessage = 'Camera stopped.';
    this.publishMirrorState(false);
  }

  private startVoiceControl(): void {
    if (!this.voiceSupported) {
      this.voiceStatus = 'Voice recognition is not supported in this browser. Try Chrome or Edge.';
      return;
    }
    if (this.voiceListening) {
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
      this.voiceListening = true;
      this.speechRecognition.start();
      this.voiceStatus = 'Listening in English. Start each command with “mirror”.';
    } catch (error) {
      this.voiceListening = false;
      this.mediaStream?.getAudioTracks().forEach(track => track.stop());
      this.voiceStatus = `Could not start voice recognition: ${this.describeError(error)}`;
    }
  }

  toggleInformationPanel(): void {
    this.informationPanelOpen = !this.informationPanelOpen;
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
    this.confirmedArchiveItemIds.clear();
    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    this.archiveSwipeIndex = -1;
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
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = event => {
      const firstChangedResult = Number.isInteger(event.resultIndex)
        ? event.resultIndex
        : Math.max(0, event.results.length - 1);
      for (let index = firstChangedResult; index < event.results.length; index += 1) {
        const transcript = event.results[index]?.[0]?.transcript.trim();
        if (transcript) {
          this.zone.run(() => this.handleRecognizedVoice(transcript));
        }
      }
    };
    recognition.onerror = event => {
      this.zone.run(() => {
        if (event.error === 'no-speech' && this.voiceListening) {
          this.voiceStatus = 'I did not hear a command. Start with “mirror” when ready.';
          return;
        }
        if ((event.error === 'network' || event.error === 'aborted') && this.voiceListening) {
          this.voiceStatus = 'Voice recognition was interrupted. Reconnecting…';
          this.scheduleVoiceRecognitionRestart(recognition);
          return;
        }
        this.voiceListening = false;
        this.voiceStatus = this.describeVoiceError(event.error);
      });
    };
    recognition.onend = () => {
      this.zone.run(() => {
        if (this.voiceListening && !this.destroyed) {
          this.scheduleVoiceRecognitionRestart(recognition, 250);
          return;
        }
        this.voiceListening = false;
        if (this.voiceStatus.startsWith('Listening')) {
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
    this.wakeWordExpiresAt = 0;
    if (this.voiceRestartTimer !== null) {
      window.clearTimeout(this.voiceRestartTimer);
      this.voiceRestartTimer = null;
    }
  }

  private scheduleVoiceRecognitionRestart(recognition: SpeechRecognitionLike, delay = 1500): void {
    if (this.voiceRestartTimer !== null || !this.voiceListening || this.destroyed) {
      return;
    }
    this.voiceRestartTimer = window.setTimeout(() => {
      this.voiceRestartTimer = null;
      if (!this.voiceListening || this.destroyed) return;
      try {
        recognition.start();
        this.voiceStatus = 'Listening in English. Start each command with “mirror”.';
      } catch (error) {
        if (this.describeError(error).includes('already started')) {
          this.scheduleVoiceRecognitionRestart(recognition, 500);
          return;
        }
        this.voiceListening = false;
        this.voiceStatus = `Could not continue voice recognition: ${this.describeError(error)}`;
      }
    }, delay);
    this.voiceStatus = 'Voice control stopped.';
    window.speechSynthesis?.cancel();
  }

  private handleRecognizedVoice(transcript: string): void {
    this.lastVoiceCommand = transcript;
    const wakeWordMatch = this.normalizeVoiceText(transcript)
      .match(/\b(?:hey\s+)?(?:mirror|mira|miroir|mirroir|miror)\b(?:\s+(.*))?/);
    if (wakeWordMatch) {
      const command = (wakeWordMatch[1] || '').trim();
      if (!command) {
        this.wakeWordExpiresAt = Date.now() + 5000;
        this.voiceStatus = 'Wake word heard. Say your command now.';
        return;
      }
      this.wakeWordExpiresAt = 0;
      this.handleVoiceCommand(command, transcript);
      return;
    }

    if (Date.now() <= this.wakeWordExpiresAt) {
      this.wakeWordExpiresAt = 0;
      this.handleVoiceCommand(transcript, transcript);
      return;
    }

    this.voiceStatus = `I heard “${transcript}”. Start with the wake word “mirror”, for example “mirror add the frames”.`;
  }

  private handleVoiceCommand(transcript: string, heardTranscript = transcript): void {
    this.lastVoiceCommand = heardTranscript;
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

    if (/^(?:open|show|display)\s+(?:the\s+)?(?:information(?:\s+panel)?|info|details|sidebar|side panel)$/.test(command)) {
      this.informationPanelOpen = true;
      this.voiceStatus = 'Information panel opened.';
      this.speak(this.voiceStatus);
      return;
    }

    if (/^(?:close|hide|dismiss)\s+(?:the\s+)?(?:information(?:\s+panel)?|info|details|sidebar|side panel)$/.test(command)) {
      this.informationPanelOpen = false;
      this.archivePanelOpen = false;
      this.closeRecommendations();
      this.voiceStatus = 'Information panel closed.';
      this.speak(this.voiceStatus);
      return;
    }

    if (/^(?:remove|close|hide|dismiss|clear)\s+(?:the\s+)?recommendations?$/.test(command)) {
      this.closeRecommendations();
      this.voiceStatus = 'Recommendations closed. Your current look is unchanged.';
      this.speak(this.voiceStatus);
      return;
    }

    if (/^(?:open|show|display)\s+(?:my\s+)?(?:the\s+)?archive$/.test(command)) {
      this.informationPanelOpen = true;
      this.archivePanelOpen = true;
      this.closeRecommendations();
      this.refreshArchiveItems();
      this.voiceStatus = 'My archive opened.';
      this.speak(this.voiceStatus);
      return;
    }

    if (/^(?:close|hide|dismiss)\s+(?:my\s+)?(?:the\s+)?archive$/.test(command)) {
      this.archivePanelOpen = false;
      this.voiceStatus = 'My archive closed.';
      this.speak(this.voiceStatus);
      return;
    }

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
      this.searchArchive(query);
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

    if (!this.archiveItemsLoaded) {
      this.pendingArchiveVoiceCommand = command;
      this.voiceStatus = 'Loading My archive and recommendations…';
      this.refreshArchiveItems();
      return true;
    }

    const terms = this.getSearchTerms(query);
    const matches = terms.length === 0
      ? []
      : this.archiveItems.filter(item =>
        this.matchesArchiveItem(item, terms)
      );

    if (matches.length === 0) {
      this.voiceStatus = `I could not find “${query}” in My archive or the recommendations.`;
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
      const recommendationIndex = this.recommendedArchiveItems.findIndex(
        recommendation => String(recommendation.id) === itemId
      );
      if (this.recommendationPanelOpen && recommendationIndex >= 0) {
        this.previewRecommendation(item, recommendationIndex);
        return true;
      }

      this.confirmedArchiveItemIds.add(itemId);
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
      this.confirmedArchiveItemIds.delete(itemId);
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
    if (!this.archiveItemsLoaded) {
      this.pendingRecommendationQuery = query;
      this.voiceStatus = 'Loading matching archive items…';
      this.refreshArchiveItems();
      return;
    }

    const terms = this.getSearchTerms(query);
    if (terms.length === 0) {
      this.voiceStatus = 'Tell me a colour or item type to search for.';
      this.speak(this.voiceStatus);
      return;
    }

    this.suggestionItems = this.archiveItems
      .filter(item => this.matchesArchiveItem(item, terms))
      .slice(0, 4);

    if (this.suggestionItems.length === 0) {
      this.closeRecommendations();
      this.voiceStatus = `I could not find archive items matching “${query}”. Try another colour or item type.`;
      this.speak(this.voiceStatus);
      return;
    }

    this.informationPanelOpen = true;
    this.archivePanelOpen = false;
    this.recommendationPanelOpen = true;
    this.recommendationPreviewItem = null;
    this.recommendationIndex = -1;
    this.voiceStatus = `I found ${this.suggestionItems.length} recommendations for “${query}”.`;
    this.speak(this.voiceStatus);
  }

  private closeRecommendations(): void {
    this.recommendationPanelOpen = false;
    this.recommendationPreviewItem = null;
    this.suggestionItems = [];
    this.recommendationIndex = -1;
    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
  }

  previewRecommendation(item: WardrobeItem, index: number): void {
    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    this.recommendationIndex = index;
    this.recommendationPreviewItem = this.toMirrorItem(item);
    this.gestureFeedback = `Previewing ${item.name}`;
    this.askVoiceQuestion(
      `Would you like to keep ${item.name} in your look? Say yes to replace the current item in that area, or no to restore it.`,
      () => this.keepRecommendation(item),
      () => {
        this.recommendationPreviewItem = null;
        this.voiceStatus = `Skipped ${item.name}. Your previous item has been restored.`;
        this.speak(this.voiceStatus);
      }
    );
  }

  private keepRecommendation(item: WardrobeItem): void {
    const mirrorItem = this.toMirrorItem(item);
    const replacedIds = new Set(this.selectedItems
      .filter(selected => this.previewReplacesSelectedItem(selected, mirrorItem))
      .map(selected => String(selected.id)));
    this.selectedItems = this.selectedItems.filter(
      selected => !replacedIds.has(String(selected.id))
    );
    replacedIds.forEach(id => this.confirmedArchiveItemIds.delete(id));
    this.confirmedArchiveItemIds.add(String(item.id));
    this.recommendationPreviewItem = null;
    this.selectItem(item);
    this.statusMessage = `Trying on ${item.name}.`;
    this.voiceStatus = `${item.name} is now in your look. Say “remove ${item.name}” to take it off.`;
    this.speak(this.voiceStatus);
  }

  private detectRecommendationSwipe(pose: NormalizedLandmark[], now: number): void {
    const swipeItems = this.archivePanelOpen
      ? this.myArchiveItems
      : this.recommendationPanelOpen ? this.recommendedArchiveItems : [];
    if (swipeItems.length === 0) {
      this.swipeGestureTracks.clear();
      this.gestureHandDetected = false;
      return;
    }
    if (now - this.lastRecommendationSwipeAt < SWIPE_COOLDOWN) {
      return;
    }

    this.gestureHandDetected = false;
    for (const wristIndex of [15, 16] as const) {
      const wrist = pose[wristIndex];
      if (
        !wrist
        || (wrist.visibility ?? 0) < 0.4
        || wrist.x < 0
        || wrist.x > 1
      ) {
        this.swipeGestureTracks.delete(wristIndex);
        continue;
      }

      this.gestureHandDetected = true;
      const x = 1 - wrist.x;
      const y = wrist.y;
      const track = this.swipeGestureTracks.get(wristIndex);
      if (
        !track
        || now - track.startedAt > SWIPE_MAX_DURATION
        || Math.abs(y - track.startY) > 0.24
        || x < track.lastX - 0.08
      ) {
        this.swipeGestureTracks.set(wristIndex, { startX: x, startY: y, lastX: x, startedAt: now });
        continue;
      }

      track.lastX = x;
      if (x - track.startX >= SWIPE_DISTANCE) {
        this.lastRecommendationSwipeAt = now;
        this.swipeGestureTracks.clear();
        if (this.archivePanelOpen) {
          this.advanceArchiveItem();
        } else {
          this.advanceRecommendation();
        }
        return;
      }
    }
  }

  private advanceArchiveItem(): void {
    const items = this.myArchiveItems;
    if (items.length === 0) {
      return;
    }

    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    const selectedIndex = items.findIndex(item =>
      this.isArchiveItemSelected(item) && !this.confirmedArchiveItemIds.has(String(item.id))
    );
    const currentIndex = this.archiveSwipeIndex >= 0 && this.archiveSwipeIndex < items.length
      ? this.archiveSwipeIndex
      : selectedIndex;
    let nextIndex = -1;
    for (let offset = 1; offset <= items.length; offset += 1) {
      const candidateIndex = currentIndex < 0 ? offset - 1 : (currentIndex + offset) % items.length;
      if (!this.confirmedArchiveItemIds.has(String(items[candidateIndex].id))) {
        nextIndex = candidateIndex;
        break;
      }
    }
    if (nextIndex < 0) {
      this.gestureFeedback = 'All archive items are kept in your look. Say “remove” to take one off.';
      this.voiceStatus = this.gestureFeedback;
      this.speak(this.voiceStatus);
      return;
    }

    this.archiveSwipeIndex = nextIndex;
    const item = items[nextIndex];
    const archiveItemIds = new Set(items.map(archiveItem => String(archiveItem.id)));
    this.selectedItems = this.selectedItems.filter(
      selected => !archiveItemIds.has(String(selected.id))
        || this.confirmedArchiveItemIds.has(String(selected.id))
    );
    this.selectItem(item);
    this.askVoiceQuestion(
      `Would you like to keep ${item.name} in your look? Say yes to keep it, or swipe right to try another item.`,
      () => {
        this.confirmedArchiveItemIds.add(String(item.id));
        this.voiceStatus = `Keeping ${item.name} in your look. Say “remove ${item.name}” to take it off.`;
        this.speak(this.voiceStatus);
      },
      () => {
        this.removeItemFromLook(String(item.id));
        this.voiceStatus = `Skipped ${item.name}. Swipe right to try another item.`;
        this.speak(this.voiceStatus);
      }
    );
    this.gestureFeedback = `Trying on ${item.name}`;
    if (this.gestureFeedbackTimer !== null) {
      window.clearTimeout(this.gestureFeedbackTimer);
    }
    this.gestureFeedbackTimer = window.setTimeout(() => {
      this.gestureFeedback = '';
      this.gestureFeedbackTimer = null;
    }, 2400);
  }

  private advanceRecommendation(): void {
    const recommendations = this.recommendedArchiveItems;
    if (recommendations.length === 0) {
      return;
    }

    const nextIndex = this.recommendationIndex < 0 ? 0 : this.recommendationIndex + 1;
    if (nextIndex >= recommendations.length) {
      this.closeRecommendations();
      this.voiceStatus = 'No more recommendations. Your original look has been restored.';
      this.speak(this.voiceStatus);
      return;
    }

    const item = recommendations[nextIndex];
    this.previewRecommendation(item, nextIndex);
    if (this.gestureFeedbackTimer !== null) {
      window.clearTimeout(this.gestureFeedbackTimer);
    }
    this.gestureFeedbackTimer = window.setTimeout(() => {
      this.gestureFeedback = '';
      this.gestureFeedbackTimer = null;
    }, 2400);
  }

  private selectItem(item: WardrobeItem): void {
    const mirrorItem = this.toMirrorItem(item);
    const slot = this.overlaySlotFor(mirrorItem);
    this.selectedItems = [
      ...this.selectedItems.filter(selected =>
        this.confirmedArchiveItemIds.has(String(selected.id))
        || this.overlaySlotFor(selected) !== slot
      ),
      mirrorItem
    ];
    this.setCurrentItem(mirrorItem);
    this.publishMirrorState();
  }

  private toMirrorItem(item: WardrobeItem): MirrorItem {
    return {
      id: String(item.id),
      name: item.name,
      category: item.category,
      slot: item.slot,
      color: item.color,
      image: item.image,
      designer: item.designer,
      price: item.price
    };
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
    this.confirmedArchiveItemIds.delete(id);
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
    if (this.archiveRefreshSubscription) {
      return true;
    }

    const userId = localStorage.getItem('the-archive-user-id') || 'default';
    this.archiveRefreshSubscription = forkJoin([
      this.http.get<any[]>(`${environment.host}/api/archive/content?type=garment`),
      this.http.get<any>(`${environment.host}/api/archive/state/${encodeURIComponent(userId)}`)
    ]).subscribe({
      next: ([entries, state]) => this.zone.run(() => {
        this.archiveRefreshSubscription = undefined;
        this.archiveItemsLoaded = true;
        this.savedLookKeys = new Set((state?.savedLooks || []).map((look: any) => look.key));
        this.likedItemIds = new Set((state?.likedIds || []).map((id: unknown) => String(id)));
        this.archiveItemIds = new Set([
          ...(state?.likedIds || []),
          ...(state?.savedItemIds || []),
          ...(state?.wardrobeItemIds || [])
        ].map((id: unknown) => String(id)));
        this.archiveItems = entries.map((item: any) => ({
          id: String(item.id), name: item.name, designer: item.designer || '', slot: item.slot,
          category: item.category || 'Accessories', color: item.color || '', price: item.price || '',
          image: item.image?.startsWith('/') ? `${environment.host}${item.image}` : item.image,
          saved: this.archiveItemIds.has(String(item.id))
        }));
        const pendingCommand = this.pendingArchiveVoiceCommand;
        this.pendingArchiveVoiceCommand = null;
        if (pendingCommand) {
          this.handleVoiceItemCommand(pendingCommand);
        }
        const pendingRecommendationQuery = this.pendingRecommendationQuery;
        this.pendingRecommendationQuery = null;
        if (pendingRecommendationQuery) {
          this.searchArchive(pendingRecommendationQuery);
        }
      }),
      error: () => this.zone.run(() => {
        this.archiveRefreshSubscription = undefined;
        this.archiveItemsLoaded = false;
        this.pendingArchiveVoiceCommand = null;
        this.archiveItems = [];
        this.likedItemIds.clear();
        this.archiveItemIds.clear();
        this.voiceStatus = 'Shared archive is unavailable. Check the backend connection.';
      })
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
      frame: ['frame', 'frames', 'glasses', 'eyewear'],
      frames: ['frame', 'frames', 'glasses', 'eyewear'],
      green: ['green', 'olive', 'pistachio'],
      glasses: ['frame', 'frames', 'glasses', 'eyewear'],
      lunettes: ['frame', 'frames', 'glasses', 'eyewear', 'lunettes'],
      pistashio: ['pistashio', 'pistachio'],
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
    if (error === 'network') {
      return 'The browser speech service lost its network connection. Listening will reconnect automatically.';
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
          this.detectRecommendationSwipe(pose, now);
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
      if (error.name === 'NotAllowedError') {
        return this.voiceSupported
          ? 'Camera or microphone permission was denied. Allow both in your browser settings, then try again.'
          : 'Camera access was denied. Allow camera access in your browser settings, then try again.';
      }
      if (error.name === 'SecurityError') {
        return 'The camera and microphone require HTTPS or localhost and permission in your browser settings.';
      }
      if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
        return this.voiceSupported ? 'No camera or microphone was found on this device.' : 'No webcam was found on this device.';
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
