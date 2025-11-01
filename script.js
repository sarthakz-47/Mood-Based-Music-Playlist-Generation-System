// ============================================
// BASIC ELEMENTS AND VARIABLES
// ============================================
const video = document.getElementById("video");
const toggleButton = document.getElementById("toggleButton");
const expressionBox = document.getElementById("expressionBox");
const loadingState = document.getElementById("loadingState");
const recommendationsSection = document.getElementById("recommendationsSection");
const favoritesSection = document.getElementById("favoritesSection");

let isCameraOn = false;  // Keeps track of camera state
let stream;              // Stores camera stream
let favorites = [];      // Stores user's favorite songs

// ============================================
// THEME TOGGLE (Light/Dark mode)
// ============================================
const themeToggle = document.getElementById('themeToggle');
const savedTheme = localStorage.getItem('theme') || 'dark';  // Default to dark mode

// Apply saved theme when page loads
document.documentElement.setAttribute('data-theme', savedTheme);

// Switch between dark and light themes
themeToggle.addEventListener('click', () => {
  const currentTheme = document.documentElement.getAttribute('data-theme');
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';

  document.documentElement.setAttribute('data-theme', newTheme);
  localStorage.setItem('theme', newTheme); // Save user's preference
});

// ============================================
// TOAST MESSAGES (Error & Success notifications)
// ============================================
function showError(message) {
  const toast = document.getElementById('errorToast');
  const messageEl = document.getElementById('errorMessage');
  messageEl.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 4000);
}

function showSuccess(message) {
  const toast = document.getElementById('successToast');
  const messageEl = document.getElementById('successMessage');
  messageEl.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}

// ============================================
// LOAD FACE DETECTION MODELS
// ============================================
toggleButton.textContent = "Loading Models...";
toggleButton.disabled = true;

// Load all face-api models
Promise.all([
  faceapi.nets.tinyFaceDetector.loadFromUri("./models"),
  faceapi.nets.faceLandmark68Net.loadFromUri("./models"),
  faceapi.nets.faceRecognitionNet.loadFromUri("./models"),
  faceapi.nets.faceExpressionNet.loadFromUri("./models"),
  faceapi.nets.ageGenderNet.loadFromUri("./models"),
])
  .then(() => {
    console.log("Models loaded successfully!");
    toggleButton.textContent = "Start Camera";
    toggleButton.disabled = false;
    toggleButton.addEventListener("click", toggleCamera);
    showSuccess("Face detection models loaded successfully!");
  })
  .catch(err => {
    console.error("Error loading models:", err);
    toggleButton.textContent = "Error Loading Models";
    showError("Failed to load face detection models. Please refresh the page.");
  });

// ============================================
// CAMERA FUNCTIONS
// ============================================

// Toggle camera on/off
async function toggleCamera() {
  if (isCameraOn) stopCamera();
  else await startCamera();
}

// Start the user's webcam
async function startCamera() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: "user" },
      audio: false,
    });
    video.srcObject = stream;
    isCameraOn = true;
    toggleButton.textContent = "Stop Camera";
    document.querySelector('.status-text').textContent = "Active";
    startDetection();
    showSuccess("Camera started successfully!");
  } catch (error) {
    console.log(error);
    if (error.name === 'NotAllowedError')
      showError("Camera permission denied. Please allow camera access.");
    else if (error.name === 'NotFoundError')
      showError("No camera found. Please connect a camera.");
    else
      showError("Failed to start camera. Please try again.");
  }
}

// Stop webcam stream
function stopCamera() {
  stream.getTracks().forEach(track => track.stop());
  video.srcObject = null;
  isCameraOn = false;
  toggleButton.textContent = "Start Camera";
  document.querySelector('.status-text').textContent = "Ready";
  showSuccess("Camera stopped.");
}

// ============================================
// FACE DETECTION & EMOTION RECOGNITION
// ============================================
function startDetection() {
  video.addEventListener("play", () => {
    // Remove old canvas if any
    const existingCanvas = document.querySelector('canvas');
    if (existingCanvas) existingCanvas.remove();

    // Create a canvas for face detection overlays
    const canvas = faceapi.createCanvasFromMedia(video);
    video.parentElement.append(canvas);
    faceapi.matchDimensions(canvas, { height: video.height, width: video.width });

    const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 });
    let noFaceDetectedCount = 0;

    // Check for faces every 200ms
    const interval = setInterval(async () => {
      if (!isCameraOn) {
        clearInterval(interval);
        canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
        return;
      }

      const detections = await faceapi
        .detectAllFaces(video, options)
        .withFaceLandmarks()
        .withFaceExpressions()
        .withAgeAndGender();

      canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);

      // If no face found
      if (detections.length === 0) {
        noFaceDetectedCount++;
        if (noFaceDetectedCount === 15) { // 3 seconds = 15 * 200ms
          expressionBox.value = "No face detected";
          document.querySelector('.emotion-icon-large').textContent = "🤷";
        }
      } else {
        noFaceDetectedCount = 0;
      }

      // Resize detection results
      const resizedDetections = faceapi.resizeResults(detections, {
        height: video.height,
        width: video.width,
      });

      // Draw detections and info
      faceapi.draw.drawDetections(canvas, resizedDetections);
      faceapi.draw.drawFaceLandmarks(canvas, resizedDetections);
      faceapi.draw.drawFaceExpressions(canvas, resizedDetections);

      // Find main emotion
      resizedDetections.forEach(detection => {
        const box = detection.detection.box;
        const drawBox = new faceapi.draw.DrawBox(box, {
          label: `${Math.round(detection.age)} year old ${detection.gender}`,
        });
        drawBox.draw(canvas);

        const expressions = detection.expressions;
        const maxValue = Math.max(...Object.values(expressions));
        const dominantExpression = Object.keys(expressions)
          .filter(item => expressions[item] === maxValue)[0];

        expressionBox.value = `${dominantExpression}`;
        updateEmotionIcon(dominantExpression);
      });
    }, 200);
  });
}

// Change emoji based on emotion detected
function updateEmotionIcon(emotion) {
  const iconMap = {
    happy: '😊',
    sad: '😢',
    angry: '😠',
    neutral: '😐',
    surprised: '😲',
    fearful: '😨',
    disgusted: '🤢'
  };
  document.querySelector('.emotion-icon-large').textContent = iconMap[emotion] || '😊';
}

// ============================================
// SPOTIFY RECOMMENDATIONS
// ============================================

// Mapping of emotions to Spotify genres (optional use)
const emotionGenreMapping = {
  happy: ['happy', 'latino', 'pop'],
  sad: ['sad', 'acoustic', 'blues'],
  angry: ['metal', 'rock', 'punk'],
  neutral: ['pop', 'classical', 'jazz'],
  surprise: ['electronic', 'k-pop', 'dance'],
  fearful: ['classical', 'ambient', 'new-age'],
  surprised: ['electronic', 'k-pop', 'dance']
};

// Fetch recommended songs from Spotify API
async function getRecommendations(emotion) {
  if (!emotion || emotion === "No face detected") {
    showError("Please detect an emotion or select a mood first!");
    return;
  }

  loadingState.style.display = "flex";
  recommendationsSection.style.display = "none";

  try {
    // Spotify access token (must be valid)
    const token = 'BQDj15tHmtY2bzvX-IeUWBku4OMiccpbiS7R72C9gUAqYcm8lFWhjBNtq9uGxl6OhKEMJszkzAtXJprfR_smq1IPjjzMYF3Y2ZG_BG8xVgUDcjmg9upolKx4AqU2by-dXYy0UyALj5cPxYH9jC3-jBHOvndTsaO6qXEKtaAghV3hXkrLXCXdBYz_dRS5B_xldi8p_KvtxYESxbekCpAqJIgp3BzaMxmXnaJTCmkkX_UhLtv5xmqxn--Hdbt75-Ozii4Sy75I_6h6VZHVxnC-ckM_5Mfk0YjyL5RWRmGO80gQgmg_tFJjDUj_9WlDLEKGe0c1';

    const response = await fetch(`https://api.spotify.com/v1/search?q=${emotion}&type=track&limit=50`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) throw new Error(`Spotify API error: ${response.status}`);

    const data = await response.json();

    if (!data.tracks || !data.tracks.items.length)
      throw new Error("No tracks found for this emotion");

    loadingState.style.display = "none";
    displayRecommendations(data.tracks.items);
    showSuccess(`Found ${data.tracks.items.length} tracks for ${emotion}!`);
  } catch (error) {
    console.error('Error fetching recommendations:', error);
    loadingState.style.display = "none";

    if (error.message.includes('401'))
      showError("Spotify token expired. Please update the token in script.js");
    else if (error.message.includes('No tracks found'))
      showError("No tracks found for this emotion. Try another mood!");
    else
      showError("Failed to fetch recommendations. Please try again.");
  }
}

// ============================================
// DISPLAY SONG RECOMMENDATIONS
// ============================================
function displayRecommendations(tracks) {
  const recommendationsDiv = document.getElementById('recommendations');
  const trackCount = document.getElementById('trackCount');

  recommendationsDiv.innerHTML = '';
  recommendationsSection.style.display = "block";
  trackCount.textContent = `${tracks.length} tracks found`;

  // Create song cards
  tracks.forEach(track => {
    const trackElement = document.createElement('div');
    trackElement.classList.add('track');

    const isFavorite = favorites.some(fav => fav.id === track.id);

    trackElement.innerHTML = `
        <div class="track-image-wrapper">
          <img src="${track.album.images[0].url}" alt="${track.name}" class="song-image">
          <button class="favorite-btn ${isFavorite ? 'active' : ''}" data-track-id="${track.id}">
            <svg class="heart-icon" viewBox="0 0 24 24" fill="${isFavorite ? 'currentColor' : 'none'}">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5..." />
            </svg>
          </button>
        </div>
        <div class="track-info">
          <p class="song-name">${track.name}</p>
          <p class="artist-name">${track.artists[0].name}</p>
        </div>
      `;

    // Open Spotify on image click
    trackElement.querySelector('.track-image-wrapper').addEventListener('click', () => {
      openSpotify(track.external_urls.spotify);
    });

    // Favorite button click
    const favoriteBtn = trackElement.querySelector('.favorite-btn');
    favoriteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFavorite(track, favoriteBtn);
    });

    recommendationsDiv.appendChild(trackElement);
  });

  // Smooth scroll to results
  recommendationsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ============================================
// FAVORITES SYSTEM
// ============================================

// Add/remove favorite songs
function toggleFavorite(track, button) {
  const index = favorites.findIndex(fav => fav.id === track.id);

  if (index > -1) {
    favorites.splice(index, 1);
    button.classList.remove('active');
    button.querySelector('.heart-icon').setAttribute('fill', 'none');
    showSuccess("Removed from favorites");
  } else {
    favorites.push(track);
    button.classList.add('active');
    button.querySelector('.heart-icon').setAttribute('fill', 'currentColor');
    showSuccess("Added to favorites!");
  }

  updateFavoritesDisplay();
}

// Update favorite songs section
function updateFavoritesDisplay() {
  const favoritesContainer = document.getElementById('favoritesContainer');

  if (favorites.length === 0) {
    favoritesSection.style.display = "none";
    return;
  }

  favoritesSection.style.display = "block";
  favoritesContainer.innerHTML = '';

  favorites.forEach(track => {
    const trackElement = document.createElement('div');
    trackElement.classList.add('track');

    trackElement.innerHTML = `
        <div class="track-image-wrapper">
          <img src="${track.album.images[0].url}" alt="${track.name}" class="song-image">
          <button class="favorite-btn active">
            <svg class="heart-icon" fill="currentColor">
              <path d="M20.84 4.61a5.5..." />
            </svg>
          </button>
        </div>
        <div class="track-info">
          <p class="song-name">${track.name}</p>
          <p class="artist-name">${track.artists[0].name}</p>
        </div>
      `;

    // Open Spotify
    trackElement.querySelector('.track-image-wrapper').addEventListener('click', () => {
      openSpotify(track.external_urls.spotify);
    });

    // Remove from favorites
    trackElement.querySelector('.favorite-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFavorite(track, e.currentTarget);
    });

    favoritesContainer.appendChild(trackElement);
  });
}

// Clear all favorites
document.getElementById('clearFavorites').addEventListener('click', () => {
  if (confirm('Are you sure you want to clear all favorites?')) {
    favorites = [];
    updateFavoritesDisplay();
    showSuccess("All favorites cleared!");
  }
});

// Open song in Spotify
function openSpotify(spotifyUrl) {
  window.open(spotifyUrl, '_blank');
}

// ============================================
// EVENT LISTENERS FOR EMOTION BUTTONS
// ============================================
document.getElementById('search').addEventListener('click', () => getRecommendations(expressionBox.value));
document.getElementById('happy').addEventListener('click', () => getRecommendations('happy'));
document.getElementById('sad').addEventListener('click', () => getRecommendations('sad'));
document.getElementById('angry').addEventListener('click', () => getRecommendations('angry'));
document.getElementById('neutral').addEventListener('click', () => getRecommendations('neutral'));
document.getElementById('surprise').addEventListener('click', () => getRecommendations('surprise'));
document.getElementById('fearful').addEventListener('click', () => getRecommendations('fearful'));
