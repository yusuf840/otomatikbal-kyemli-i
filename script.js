// Firebase SDK'ları import et
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import { getDatabase, ref, set, get, onValue, push } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js';

// Firebase yapılandırması
const firebaseConfig = {
    apiKey: "AIzaSyB6Y2eTIhPcUv6F1aYUwrFcVqFu_rKx6h8",
    authDomain: "balikyemligi.firebaseapp.com",
    databaseURL: "https://balikyemligi-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "balikyemligi",
    storageBucket: "balikyemligi.firebasestorage.app",
    messagingSenderId: "567261350920",
    appId: "1:567261350920:web:50f59e1e59614a473795bd",
    measurementId: "G-C20RFMZEX2"
};

const app = initializeApp(firebaseConfig);
const database = getDatabase(app);

// Sabitler
const CORRECT_PASSWORD = "balik2025";
const DB_PATH = "feeder";
const OFFLINE_TIMEOUT = 60000; // 60 saniye
const COMMAND_TIMEOUT = 60000; // 60 saniye

// DOM Elementleri
const loginScreen = document.getElementById('loginScreen');
const mainScreen = document.getElementById('mainScreen');
const passwordInput = document.getElementById('passwordInput');
const loginBtn = document.getElementById('loginBtn');
const loginError = document.getElementById('loginError');
const logoutBtn = document.getElementById('logoutBtn');

const manualAmountSlider = document.getElementById('manualAmount');
const manualAmountValue = document.getElementById('manualAmountValue');
const manualFeedBtn = document.getElementById('manualFeedBtn');

const scheduleTime = document.getElementById('scheduleTime');
const scheduleAmount = document.getElementById('scheduleAmount');
const addScheduleBtn = document.getElementById('addScheduleBtn');
const scheduleList = document.getElementById('scheduleList');

const connectionStatus = document.getElementById('connectionStatus');
const lastFeedTime = document.getElementById('lastFeedTime');
const deviceStatus = document.getElementById('deviceStatus');

// Giriş kontrolü
function checkLogin() {
    const isLoggedIn = localStorage.getItem('fishFeederLoggedIn');
    if (isLoggedIn === 'true') {
        showMainScreen();
    }
}

// Giriş
function login() {
    const password = passwordInput.value.trim();
    
    if (!password) {
        showError('Lütfen parola giriniz');
        return;
    }
    
    if (password === CORRECT_PASSWORD) {
        localStorage.setItem('fishFeederLoggedIn', 'true');
        showMainScreen();
    } else {
        showError('Hatalı parola!');
        passwordInput.value = '';
        passwordInput.focus();
    }
}

// Çıkış
function logout() {
    localStorage.removeItem('fishFeederLoggedIn');
    showLoginScreen();
}

// Hata göster
function showError(message) {
    loginError.textContent = message;
    loginError.classList.add('show');
    
    passwordInput.style.animation = 'shake 0.5s';
    
    setTimeout(() => {
        loginError.classList.remove('show');
        passwordInput.style.animation = '';
    }, 3000);
}

// Ekran geçişleri
function showMainScreen() {
    loginScreen.classList.add('fade-out');
    
    setTimeout(() => {
        mainScreen.classList.remove('hidden');
        mainScreen.classList.add('visible');
        initializeFirebaseListeners();
        loadSchedules();
    }, 600);
}

function showLoginScreen() {
    mainScreen.classList.remove('visible');
    mainScreen.classList.add('hidden');
    
    setTimeout(() => {
        loginScreen.classList.remove('fade-out');
        passwordInput.value = '';
    }, 300);
}

// Slider
manualAmountSlider.addEventListener('input', (e) => {
    manualAmountValue.textContent = e.target.value;
});

// Manuel yemleme butonu - v2.0 ACK mekanizması
manualFeedBtn.addEventListener('click', async () => {
    const amount = parseInt(manualAmountSlider.value);
    
    manualFeedBtn.disabled = true;
    const originalText = manualFeedBtn.innerHTML;
    manualFeedBtn.innerHTML = '<span class="loading"></span> İşleniyor...';
    
    try {
        const now = Date.now();
        const requestId = 'req_' + now;
        const expiresAt = now + COMMAND_TIMEOUT;
        
        // Komut oluştur
        await set(ref(database, `${DB_PATH}/commands/manualFeed`), {
            requestId: requestId,
            amount: amount,
            createdAt: now,
            status: 'pending',
            handledAt: 0,
            expiresAt: expiresAt
        });
        
        manualFeedBtn.innerHTML = '<span class="loading"></span> ESP32 bekliyor...';
        
        // Komutun işlenme yanıtını dinle
        const commandRef = ref(database, `${DB_PATH}/commands/manualFeed`);
        const unsubscribe = onValue(commandRef, (snapshot) => {
            const command = snapshot.val();
            
            if (!command) {
                unsubscribe();
                return;
            }
            
            if (command.status === 'completed') {
                manualFeedBtn.classList.add('success-animation');
                manualFeedBtn.innerHTML = '✓ Yemleme Başarılı!';
                
                setTimeout(() => {
                    manualFeedBtn.innerHTML = originalText;
                    manualFeedBtn.disabled = false;
                    manualFeedBtn.classList.remove('success-animation');
                }, 2000);
                
                unsubscribe();
            } else if (command.status === 'failed' || command.status === 'expired') {
                alert('Yemleme başarısız: ' + command.status);
                manualFeedBtn.innerHTML = originalText;
                manualFeedBtn.disabled = false;
                unsubscribe();
            }
        });
        
        // Timeout kontrolü
        setTimeout(() => {
            const snapshot = get(commandRef);
            snapshot.then((snap) => {
                const cmd = snap.val();
                if (cmd && cmd.status === 'pending') {
                    alert('ESP32 yanıt vermedi. Cihazın çevrimiçi olduğundan emin olun.');
                    manualFeedBtn.innerHTML = originalText;
                    manualFeedBtn.disabled = false;
                }
            });
        }, COMMAND_TIMEOUT);
        
    } catch (error) {
        console.error('Manuel yemleme hatası:', error);
        alert('Komut gönderilemedi. Lütfen tekrar deneyin.');
        manualFeedBtn.innerHTML = originalText;
        manualFeedBtn.disabled = false;
    }
});

// Program ekleme
addScheduleBtn.addEventListener('click', async () => {
    const time = scheduleTime.value;
    const amount = parseInt(scheduleAmount.value);
    
    if (!time) {
        alert('Lütfen bir saat seçin');
        return;
    }
    
    if (amount < 1 || amount > 10) {
        alert('Miktar 1-10 arasında olmalıdır');
        return;
    }
    
    try {
        const [hour, minute] = time.split(':').map(Number);
        
        // Aynı saatte program var mı kontrol et
        const schedulesRef = ref(database, `${DB_PATH}/schedules`);
        const snapshot = await get(schedulesRef);
        const schedules = snapshot.val() || {};
        
        for (let key in schedules) {
            if (schedules[key].hour === hour && schedules[key].minute === minute) {
                alert('Bu saatte zaten bir yemleme programı var!');
                return;
            }
        }
        
        // Yeni program ekle
        const newScheduleRef = push(ref(database, `${DB_PATH}/schedules`));
        await set(newScheduleRef, {
            enabled: true,
            hour: hour,
            minute: minute,
            amount: amount,
            days: [0, 1, 2, 3, 4, 5, 6], // Her gün
            lastTriggered: '',
            createdAt: Date.now()
        });
        
        scheduleTime.value = '08:00';
        scheduleAmount.value = '5';
        
    } catch (error) {
        console.error('Program ekleme hatası:', error);
        alert('Program eklenemedi. Lütfen tekrar deneyin.');
    }
});

// Programları yükle
function loadSchedules() {
    const schedulesRef = ref(database, `${DB_PATH}/schedules`);
    
    onValue(schedulesRef, (snapshot) => {
        const schedules = snapshot.val() || {};
        renderSchedules(schedules);
    });
}

// Programları render et
function renderSchedules(schedules) {
    scheduleList.innerHTML = '';
    
    const scheduleArray = Object.entries(schedules);
    
    if (scheduleArray.length === 0) {
        scheduleList.innerHTML = `
            <div class="empty-schedule">
                <div class="empty-schedule-icon">📅</div>
                <p>Henüz yemleme programı eklenmemiş</p>
                <p style="font-size: 12px; margin-top: 5px;">Yukarıdaki formu kullanarak program ekleyebilirsiniz</p>
            </div>
        `;
        return;
    }
    
    // Saate göre sırala
    scheduleArray.sort((a, b) => {
        const timeA = a[1].hour * 60 + a[1].minute;
        const timeB = b[1].hour * 60 + b[1].minute;
        return timeA - timeB;
    });
    
    scheduleArray.forEach(([key, schedule]) => {
        const hourStr = String(schedule.hour).padStart(2, '0');
        const minuteStr = String(schedule.minute).padStart(2, '0');
        const timeStr = `${hourStr}:${minuteStr}`;
        
        const scheduleItem = document.createElement('div');
        scheduleItem.className = `schedule-item ${schedule.enabled ? '' : 'disabled'}`;
        scheduleItem.innerHTML = `
            <div class="schedule-info">
                <div class="schedule-time">${timeStr}</div>
                <div class="schedule-amount">
                    <span>Miktar:</span>
                    <span class="schedule-amount-value">${schedule.amount}/10</span>
                </div>
            </div>
            <div class="schedule-controls">
                <label class="toggle-switch">
                    <input type="checkbox" ${schedule.enabled ? 'checked' : ''} onchange="toggleSchedule('${key}')">
                    <span class="toggle-slider"></span>
                </label>
                <button class="btn-delete" onclick="deleteSchedule('${key}')" title="Sil">🗑️</button>
            </div>
        `;
        scheduleList.appendChild(scheduleItem);
    });
}

// Program aktif/pasif
window.toggleSchedule = async function(key) {
    try {
        const scheduleRef = ref(database, `${DB_PATH}/schedules/${key}`);
        const snapshot = await get(scheduleRef);
        const schedule = snapshot.val();
        
        if (schedule) {
            await set(ref(database, `${DB_PATH}/schedules/${key}/enabled`), !schedule.enabled);
        }
    } catch (error) {
        console.error('Program durumu değiştirme hatası:', error);
        alert('İşlem başarısız. Lütfen tekrar deneyin.');
    }
};

// Program silme
window.deleteSchedule = async function(key) {
    if (!confirm('Bu yemleme programını silmek istediğinizden emin misiniz?')) {
        return;
    }
    
    try {
        await set(ref(database, `${DB_PATH}/schedules/${key}`), null);
    } catch (error) {
        console.error('Program silme hatası:', error);
        alert('Program silinemedi. Lütfen tekrar deneyin.');
    }
};

// Firebase dinleyicileri
function initializeFirebaseListeners() {
    // Cihaz durumu
    const deviceRef = ref(database, `${DB_PATH}/device`);
    onValue(deviceRef, (snapshot) => {
        const device = snapshot.val();
        
        if (device && device.lastSeen) {
            const now = Date.now();
            const timeDiff = now - device.lastSeen;
            
            if (timeDiff < OFFLINE_TIMEOUT) {
                deviceStatus.textContent = `Çevrimiçi (${device.firmware})`;
                connectionStatus.textContent = 'Bağlı';
                connectionStatus.className = 'status-badge online';
            } else {
                deviceStatus.textContent = 'Çevrimdışı';
                connectionStatus.textContent = 'Bağlantı Kesildi';
                connectionStatus.className = 'status-badge offline';
            }
        } else {
            deviceStatus.textContent = 'Hiç Bağlanmadı';
            connectionStatus.textContent = 'Bekleniyor';
            connectionStatus.className = 'status-badge offline';
        }
    });
    
    // Periyodik kontrol
    setInterval(async () => {
        const snapshot = await get(ref(database, `${DB_PATH}/device/lastSeen`));
        const lastSeen = snapshot.val();
        
        if (lastSeen) {
            const now = Date.now();
            const timeDiff = now - lastSeen;
            
            if (timeDiff < OFFLINE_TIMEOUT) {
                deviceStatus.textContent = 'Çevrimiçi';
                connectionStatus.textContent = 'Bağlı';
                connectionStatus.className = 'status-badge online';
            } else {
                deviceStatus.textContent = 'Çevrimdışı';
                connectionStatus.textContent = 'Bağlantı Kesildi';
                connectionStatus.className = 'status-badge offline';
            }
        }
    }, 10000);
    
    // Son yemleme zamanı
    const lastFeedRef = ref(database, `${DB_PATH}/history/lastFeed`);
    onValue(lastFeedRef, (snapshot) => {
        const lastFeed = snapshot.val();
        if (lastFeed && lastFeed.timestamp) {
            const date = new Date(lastFeed.timestamp);
            lastFeedTime.textContent = formatDate(date) + ` (${lastFeed.amount}/10)`;
        } else {
            lastFeedTime.textContent = 'Henüz yemleme yapılmadı';
        }
    });
}

// Tarih formatlama
function formatDate(date) {
    if (isNaN(date.getTime())) {
        return 'Geçersiz tarih';
    }
    
    const now = new Date();
    const diff = now - date;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    
    if (minutes < 1) return 'Az önce';
    if (minutes < 60) return `${minutes} dakika önce`;
    if (hours < 24) return `${hours} saat önce`;
    if (days < 7) return `${days} gün önce`;
    
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();
    const hour = date.getHours().toString().padStart(2, '0');
    const minute = date.getMinutes().toString().padStart(2, '0');
    
    return `${day}.${month}.${year} ${hour}:${minute}`;
}

// Event Listeners
loginBtn.addEventListener('click', login);
logoutBtn.addEventListener('click', logout);

passwordInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        login();
    }
});

// Sayfa yüklendiğinde
window.addEventListener('DOMContentLoaded', () => {
    checkLogin();
});