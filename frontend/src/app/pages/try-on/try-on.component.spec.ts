import { TryOnComponent } from './try-on.component';
import { WardrobeItem } from '../../global/models/wardrobe-item.model';

describe('TryOnComponent archive browsing', () => {
  const garments: WardrobeItem[] = [
    { id: 'tee-1', name: 'Forest Tee', designer: 'Studio A', category: 'Clothing', slot: 'upper', color: 'Forest', price: '', image: '', saved: true },
    { id: 'trousers-1', name: 'Wide Trousers', designer: 'Studio A', category: 'Clothing', slot: 'lower', color: 'Charcoal', price: '', image: '', saved: false }
  ];

  const createComponent = (): TryOnComponent => {
    const component = Object.create(TryOnComponent.prototype) as TryOnComponent;
    Object.assign(component, {
      archiveView: 'items',
      archiveBoards: [],
      archiveOutfits: [],
      archiveLooks: [],
      activeArchiveBoardId: null,
      archivePanelOpen: false,
      informationPanelOpen: true,
      informationPosition: 'right',
      archiveItemsLoaded: true,
      archiveItems: garments,
      archiveItemIds: new Set(['tee-1']),
      selectedItems: [],
      confirmedArchiveItemIds: new Set<string>(),
      recommendationPanelOpen: false,
      recommendationPreviewItem: null,
      recommendationIndex: -1,
      archiveSwipeIndex: -1,
      cameraZoomTarget: null,
      videoWidth: 1280,
      videoHeight: 720,
      poseLandmarks: [],
      faceLandmarks: []
    });
    return component;
  };

  it('zooms to a spoken body area and restores the normal camera view', () => {
    const component = createComponent();
    const speechOutput = spyOn(window.speechSynthesis, 'speak');

    (component as any).handleVoiceCommand('zoom on the shoes');

    expect(component.cameraZoomTarget).toBe('shoes');
    expect(component.cameraZoomLabel).toBe('SHOES');
    expect(component.cameraTransform).toContain('scale(2.2)');
    expect(speechOutput).not.toHaveBeenCalled();

    (component as any).handleVoiceCommand('zoom out');

    expect(component.cameraZoomTarget).toBeNull();
    expect(component.cameraTransform).toBe('scaleX(-1)');
  });

  it('accepts French zoom commands for the mirror', () => {
    const component = createComponent();
    spyOn<any>(component, 'speak').and.stub();

    (component as any).handleVoiceCommand('zoome sur les chaussures');
    expect(component.cameraZoomTarget).toBe('shoes');

    (component as any).handleVoiceCommand('dézoome');
    expect(component.cameraZoomTarget).toBeNull();
  });

  it('moves and opens the information panel to each requested screen edge', () => {
    const component = createComponent();
    Object.assign(component, { informationPanelOpen: false });
    spyOn<any>(component, 'speak').and.stub();

    for (const position of ['left', 'right', 'top', 'bottom'] as const) {
      (component as any).handleVoiceCommand(`move the information panel to the ${position}`);

      expect(component.informationPosition).toBe(position);
      expect(component.informationPanelOpen).toBeTrue();
    }
  });

  it('accepts French commands to reposition the information panel', () => {
    const component = createComponent();
    spyOn<any>(component, 'speak').and.stub();

    (component as any).handleVoiceCommand('déplace les infos à gauche');
    expect(component.informationPosition).toBe('left');

    (component as any).handleVoiceCommand('mets les informations en bas');
    expect(component.informationPosition).toBe('bottom');
  });

  it('opens the archive on saved pieces rather than all catalogue garments', () => {
    const component = createComponent();

    expect(component.archiveSwipeEntries.map(entry => entry.name)).toEqual(['Forest Tee']);
  });

  it('previews the first saved piece when opening the archive', () => {
    const component = createComponent();
    const preview = spyOn<any>(component, 'previewArchiveEntry').and.stub();
    spyOn<any>(component, 'askVoiceQuestion').and.stub();
    spyOn<any>(component, 'setGestureFeedback').and.stub();

    component.openArchiveView('items');

    expect(component.archiveSwipeIndex).toBe(0);
    expect(preview).toHaveBeenCalledWith(jasmine.objectContaining({ name: 'Forest Tee' }));
  });

  it('previews the first saved outfit when opening outfits', () => {
    const component = createComponent();
    Object.assign(component, {
      archiveOutfits: [{ id: 'outfit-1', name: 'Weekend Layers', garmentIds: ['trousers-1'] }]
    });
    const preview = spyOn<any>(component, 'previewArchiveEntry').and.stub();
    spyOn<any>(component, 'askVoiceQuestion').and.stub();
    spyOn<any>(component, 'setGestureFeedback').and.stub();

    component.openArchiveView('outfits');

    expect(component.archiveSwipeIndex).toBe(0);
    expect(preview).toHaveBeenCalledWith(jasmine.objectContaining({ name: 'Weekend Layers' }));
  });

  it('preserves the current archive location when hiding and reopening information', () => {
    const component = createComponent();
    const pendingQuestion = { prompt: 'Keep this outfit?', onYes: () => undefined, onNo: () => undefined };
    Object.assign(component, {
      informationPanelOpen: true,
      archivePanelOpen: true,
      archiveView: 'outfits',
      archiveSwipeIndex: 1,
      pendingVoiceQuestion: pendingQuestion,
      voiceQuestion: pendingQuestion.prompt
    });
    spyOn<any>(component, 'speak').and.stub();

    (component as any).handleVoiceCommand('close information');
    expect(component.informationPanelOpen).toBeFalse();
    expect(component.archivePanelOpen).toBeTrue();
    expect(component.archiveView).toBe('outfits');
    expect(component.archiveSwipeIndex).toBe(1);
    expect((component as any).pendingVoiceQuestion).toBe(pendingQuestion);

    (component as any).handleVoiceCommand('open information');
    expect(component.informationPanelOpen).toBeTrue();
    expect(component.archivePanelOpen).toBeTrue();
    expect(component.archiveView).toBe('outfits');
    expect(component.archiveSwipeIndex).toBe(1);
    expect((component as any).pendingVoiceQuestion).toBe(pendingQuestion);
  });

  it('puts the first recommendation on the mirror when recommendations open', () => {
    const component = createComponent();
    spyOn<any>(component, 'getSearchTerms').and.returnValue(['forest']);
    spyOn<any>(component, 'matchesArchiveItem').and.returnValue(true);
    spyOn<any>(component, 'askVoiceQuestion').and.stub();
    spyOn<any>(component, 'setGestureFeedback').and.stub();

    (component as any).searchArchive('forest tee');

    expect(component.recommendationPanelOpen).toBeTrue();
    expect(component.recommendationIndex).toBe(0);
    expect(component.isRecommendationOnMirror(garments[0])).toBeTrue();
  });

  it('resolves board garments and outfits into swipeable garment groups', () => {
    const component = createComponent();
    Object.assign(component, {
      archiveView: 'board',
      activeArchiveBoardId: 'board-1',
      archiveOutfits: [{
        id: 'outfit-1',
        name: 'Weekend Layers',
        garmentIds: ['tee-1', 'trousers-1']
      }],
      archiveBoards: [{
        id: 'board-1',
        name: 'Weekend Edit',
        items: [
          { entityType: 'garment', entityId: 'tee-1', position: 0 },
          { entityType: 'outfit', entityId: 'outfit-1', position: 1 }
        ]
      }]
    });

    const entries = component.archiveSwipeEntries;
    expect(entries.map(entry => entry.name)).toEqual(['Forest Tee', 'Weekend Layers']);
    expect(entries[1].items.map(item => item.id)).toEqual(['tee-1', 'trousers-1']);
  });

  it('asks where to save a spoken archive item and resolves a named board', () => {
    const component = createComponent();
    Object.assign(component, {
      archiveBoards: [{ id: 'board-1', name: 'Weekend Edit' }]
    });
    spyOn<any>(component, 'speak').and.stub();
    const commit = spyOn<any>(component, 'commitArchiveSave').and.stub();

    (component as any).handleVoiceCommand('save the Forest Tee in my archive');

    expect((component as any).pendingArchiveSave).toEqual({ kind: 'item', item: garments[0] });
    expect(component.voiceQuestion).toContain('Where should I save Forest Tee?');

    (component as any).handleVoiceCommand('Weekend Edit board');

    expect(commit).toHaveBeenCalledWith(
      { kind: 'item', item: garments[0] },
      { type: 'board', board: { id: 'board-1', name: 'Weekend Edit' } }
    );
  });

  it('captures the current mirror look as an outfit and accepts My Outfits', () => {
    const component = createComponent();
    Object.assign(component, {
      selectedItems: [{
        id: 'tee-1',
        name: 'Forest Tee',
        category: 'Clothing',
        color: 'Forest',
        image: ''
      }]
    });
    spyOn<any>(component, 'speak').and.stub();
    const commit = spyOn<any>(component, 'commitArchiveSave').and.stub();

    (component as any).handleVoiceCommand('save this outfit in my archive');

    expect((component as any).pendingArchiveSave).toEqual({
      kind: 'outfit',
      itemIds: ['tee-1'],
      name: 'Forest Tee'
    });
    expect(component.voiceQuestion).toContain('My Outfits');

    (component as any).handleVoiceCommand('My Outfits');

    expect(commit).toHaveBeenCalledWith(
      { kind: 'outfit', itemIds: ['tee-1'], name: 'Forest Tee' },
      { type: 'outfits' }
    );
  });

  it('accepts the spoken destination without requiring the wake word again', () => {
    const component = createComponent();
    const save = { kind: 'item', item: garments[0] };
    Object.assign(component, {
      archiveBoards: [{ id: 'board-1', name: 'Weekend Edit' }],
      pendingArchiveSave: save,
      pendingArchiveSavePrompted: true,
      pendingVoiceResponseExpiresAt: Date.now() + 30_000
    });
    spyOn<any>(component, 'speak').and.stub();
    const commit = spyOn<any>(component, 'commitArchiveSave').and.stub();

    (component as any).handleRecognizedVoice('Weekend Edit');

    expect(commit).toHaveBeenCalledWith(
      save,
      { type: 'board', board: { id: 'board-1', name: 'Weekend Edit' } }
    );
  });

  it('keeps the save destination pending after an invalid choice', () => {
    const component = createComponent();
    Object.assign(component, {
      pendingArchiveSave: { kind: 'item', item: garments[0] }
    });
    spyOn<any>(component, 'speak').and.stub();

    (component as any).handleVoiceCommand('somewhere else');

    expect((component as any).pendingArchiveSave).toEqual({ kind: 'item', item: garments[0] });
    expect(component.voiceStatus).toContain('My archive');
  });
});
