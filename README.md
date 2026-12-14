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

The Angular app is the large-screen mirror. It opens at `/mirror`, waits for a phone selection, and displays the selected pieces over the webcam preview. Use **Clear current look** or the voice controls for mirror-native actions; **Save this look** adds the outfit to the shared archive. Say “Mirror, recommend green T-shirts” to open matching recommendations; swipe right to preview them without changing your current look. While recommendations are open, say “Mirror, add the pistachio T-shirt” to jump to that recommendation, then swipe right to continue browsing. Say “Mirror, remove recommendations” to close the panel. Camera and microphone permissions remain controlled by the browser. Face and pose landmarks are processed locally; the webcam stream is not uploaded or recorded. MediaPipe models are downloaded on first use. The webcam overlays are temporary 2D category previews, not exact garment-fit simulations.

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
