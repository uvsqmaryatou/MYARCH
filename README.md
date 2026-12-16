# fullstack-template

## Docker Variant

What you will need:
* Docker 

Tested on: 
* Docker Engine v20.10.17
* Docker Desktop v4.10.1.

### Useful commands
Inside *`integration`* folder you can use the following commands:

> Run application (and build):
```sh
docker-compose up --build
```

> Run application (with full logging available):
```sh
docker-compose up
```

> Run application (detached mode/with no logging available):
```sh
docker-compose up -d
```

> Stop application:
```sh
docker-compose down
```

> View logs for specific project/container of the application (e.g., backend):
```sh
docker-compose logs -f backend
```

## Verbose Variant

What you will need:
* NodeJS
* Angular
* MongoDB

Tested on: 
* NodeJS v18.12.1
* Angular v14.2.8
* MongoDB v4.4

### Useful commands
Before running the application and after every new node_module is installed using `npm install @package-name`, all project members must execute in both *`backend`* and *`frontend`*:
```sh
npm install
``` 

For frontend, inside *`frontend`* folder:

> Run frontend:
```sh
ng serve
```

> Run frontend (open access from other devices using server's IP):
```sh
ng serve --host 0.0.0.0
```

### Virtual mirror

Say “Mirror, zoom in on the shoes” to zoom in on a tracked area; face, upper body, waist, arms, legs, and full body are also supported. Say “Mirror, zoom out” or “Mirror, return to normal view” to restore the full camera view.

Say “Mirror, move the information panel to the left/right/top/bottom” to reposition the information panel, or “Mirror, déplace les infos à gauche/à droite/en haut/en bas”. The panel opens when moved. French speech recognition is selected automatically when the browser language is French.

The Angular app is the large-screen mirror. It opens at `/mirror`, waits for a phone selection, and displays the selected pieces over the webcam preview. Use **Clear current look** or the voice controls for mirror-native actions; **Save this look** adds the outfit to the shared archive. Say “Mirror, save the green shirt in my archive” to save a piece or “Mirror, save this outfit in my archive” to save the current look as an outfit. The mirror then asks for a destination: choose **My archive** for a piece, **My Outfits** for an outfit, or say the name of an existing board. Saving an outfit to a board also adds it to **My Outfits**. Say “Mirror, open my archive” to browse saved and liked pieces; the archive panel also lists the user's boards so they can be opened by tapping or by saying “Mirror, open [board name] board”. Say “Mirror, open my outfits” to browse saved outfits directly. Opening a saved-pieces, outfits, or board view automatically previews its first available entry, marked **ON YOU**; swipe right to preview the next entry, say “yes” to keep it in the current look, or swipe again to skip it. Say “Mirror, recommend green T-shirts” to open matching recommendations; the first recommendation is previewed automatically and marked **ON YOU**. Swipe right to preview another recommendation without changing your saved look. While recommendations are open, say “Mirror, add the pistachio T-shirt” to jump to that recommendation, then swipe right to continue browsing. Say “Mirror, remove recommendations” to close the panel. Camera and microphone permissions remain controlled by the browser. Face and pose landmarks are processed locally; the webcam stream is not uploaded or recorded. MediaPipe models are downloaded on first use. The webcam overlays are temporary 2D category previews, not exact garment-fit simulations.

For backend, inside *`backend`* folder:
> Run backend:
```sh
npm run dev
```

**Do not forget**: mongod.exe (if on Windows) must be running for the Database to be used. 

### Shared mobile mirror

The mobile app is the content and wardrobe control center. The Angular app is the Smart Mirror and opens directly on `/mirror`. Both use the same backend and MongoDB database: `archive_content` stores canonical looks, garments, designers, collections and edits; `user_archives` stores likes, saved item IDs, wardrobe IDs and saved outfits. Stable content IDs are sent in the mirror state, which is persisted in `mirror_snapshots`. Startup inserts the initial catalog only when an ID is absent, so later runs preserve edits. The backend serves the catalog images from `/media`.

Start MongoDB, then start `backend`, `frontend` and `Mobile_Version`. The local URLs are `http://localhost:8080`, `http://localhost:4200` and `http://localhost:8443`. Open the Angular mirror on the computer and the mobile Vite URL on the phone using the computer’s LAN IP. On the phone, open **Mirror**; set **Shared backend address** to the computer’s reachable backend URL (for example `http://192.168.1.20:8080` on the same Wi-Fi), and choose **Launch desktop mirror**. Select a runway look or garment on the phone to update the mirror without refreshing. Likes, wardrobe changes and saved outfits use the shared database. Mirror changes and saves are sent back to the phone over Socket.IO. Older desktop archive and saved-look entries in local storage are imported into the shared database on first mirror launch.

Use the computer’s LAN address rather than `localhost` on the phone. Direct browser speech recognition needs HTTPS; on local HTTP, use the phone keyboard’s dictation microphone in the mirror command field. HTTPS is also needed for camera access from a phone or connections over the public internet. The desktop browser must already have the mirror open and connected, since a web page cannot start a browser that is closed. The current app uses a shared default profile because it has no sign-in flow; both devices therefore see the same archive.

## Fashion catalogue imports

The backend can import a small, repeatable sample of runway metadata and fashion products into the same MongoDB `archive_content` catalogue used by mobile and the desktop mirror. From `backend/`, run:

```sh
npm run import:fashion -- --source=vogue --limit=160 --designers=20 --scan-rows=5000
npm run import:fashion -- --source=channel3 --products=250
```

The Vogue importer reads metadata rows only from the [ROSCOSMOS runway dataset](https://huggingface.co/datasets/ROSCOSMOS/Vogue-Runway-Weburl-Dataset). The dataset does not grant rights to the linked Vogue photographs, so the app displays a local placeholder and retains the source URL as metadata; it never downloads or republishes those photos. Garment-to-look relationships are kept in `look_garments` and are only added explicitly.

Channel3 import requires a free API key in the backend environment (`CHANNEL3_API_KEY`); never put it in the mobile or desktop frontend. The importer makes a limited number of category searches and stores product records with a two-hour cache expiry. Product details are refreshed from Channel3 when an individual product is opened; retailer URLs are short-lived and should not be treated as permanent. Channel3 publisher terms require commission disclosure near tracked links and restrict storing a significant portion of its catalogue. See [Channel3 Fashion API](https://channel3.ai/product-data/fashion) and [publisher terms](https://channel3.ai/terms/publishers).

The import command records each run in `fashion_import_runs`. It can also run both sources with `--source=all`; a missing Channel3 key is recorded as a failed Channel3 run while Vogue can still import independently.

Runway cards use five locally hosted Unsplash photographs as **illustrative editorial images**, not as photographs of the listed Vogue looks. The UI labels them as illustrations and links each look to the photographer’s Unsplash page. Credits: [Kenula Abeywickrama](https://unsplash.com/photos/model-walks-down-a-runway-at-a-fashion-show-rRW3DVOFuIY), [Kenula Abeywickrama](https://unsplash.com/photos/fashion-model-walks-runway-in-stylish-outfit-q4zfR5vfY_U), [Lena Ruffinatto](https://unsplash.com/photos/models-walk-during-a-fashion-show-backstage-316484bgQS4), [Joel Mott](https://unsplash.com/photos/woman-wearing-floral-dress-at-the-street-kvxohKMEWbE), and [Jayson Hinrichsen](https://unsplash.com/photos/woman-wearing-denim-jacket-c7Rty-qE79o). They are used under the [Unsplash License](https://unsplash.com/license).
