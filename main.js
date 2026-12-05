const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("path");
const fs = require("fs");

let mainWindow;

// مسار التخزين المحمي في نظام الويندوز (لا يتأثر بمسح بيانات المتصفح)
const userDataDir = app.getPath("userData");
const dbFilePath = path.join(userDataDir, "ruknsoft_kbb_vault.json");
const autoBackupDir = path.join(userDataDir, "AutoBackups");

function ensureStorageDirs() {
  if (!fs.existsSync(userDataDir)) fs.mkdirSync(userDataDir, { recursive: true });
  if (!fs.existsSync(autoBackupDir)) fs.mkdirSync(autoBackupDir, { recursive: true });
}

// إنشاء نسخة احتياطية تلقائية محمية مع الاحتفاظ بآخر 30 نسخة
function createAutoBackup(rawJsonString) {
  try {
    ensureStorageDirs();
    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}_${String(now.getHours()).padStart(2, "0")}-${String(
      now.getMinutes()
    ).padStart(2, "0")}-${String(now.getSeconds()).padStart(2, "0")}`;

    const backupFile = path.join(autoBackupDir, `RuknSoft_AutoBackup_${stamp}.rkb`);
    fs.writeFileSync(backupFile, rawJsonString, "utf8");

    // تنظيف النسخ الأقدم من 30 نسخة لتوفير المساحة
    const files = fs
      .readdirSync(autoBackupDir)
      .filter((f) => f.endsWith(".rkb"))
      .sort()
      .reverse();

    if (files.length > 30) {
      for (const oldFile of files.slice(30)) {
        fs.unlinkSync(path.join(autoBackupDir, oldFile));
      }
    }
  } catch (err) {
    console.error("AutoBackup Error:", err);
  }
}

function createWindow() {
  ensureStorageDirs();

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: "Kiro • Besho • Bob — RuknSoft Enterprise",
    autoHideMenuBar: true,
    backgroundColor: "#060b19",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.maximize();
  mainWindow.loadFile("index.html");
}

// قراءة قاعدة البيانات من الهارد
ipcMain.handle("db:load", async () => {
  try {
    ensureStorageDirs();
    if (!fs.existsSync(dbFilePath)) return null;
    const content = fs.readFileSync(dbFilePath, "utf8");
    return JSON.parse(content);
  } catch (err) {
    console.error("DB Load Error:", err);
    return null;
  }
});

// حفظ قاعدة البيانات + عمل نسخة احتياطية تلقائية
ipcMain.handle("db:save", async (_event, stateObj) => {
  try {
    ensureStorageDirs();
    const payload = JSON.stringify(
      {
        ...stateObj,
        _meta: {
          brand: "RuknSoft",
          updatedAt: new Date().toISOString()
        }
      },
      null,
      2
    );
    fs.writeFileSync(dbFilePath, payload, "utf8");
    createAutoBackup(payload);
    return { ok: true, backupPath: autoBackupDir };
  } catch (err) {
    console.error("DB Save Error:", err);
    return { ok: false, error: err.message };
  }
});

// تصدير نسخة احتياطية يدوية (على فلاشة أو أي مكان يختاره المستخدم)
ipcMain.handle("backup:export", async (_event, stateObj) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: "حفظ نسخة احتياطية محمية — RuknSoft",
      defaultPath: `RuknSoft_Backup_${today}.rkb`,
      filters: [{ name: "RuknSoft Protected Backup (*.rkb)", extensions: ["rkb", "json"] }]
    });

    if (canceled || !filePath) return { ok: false, canceled: true };

    const payload = JSON.stringify(
      {
        ...stateObj,
        _backupSignature: "RUKNSOFT_ENTERPRISE_VAULT_V2",
        _exportedAt: new Date().toISOString()
      },
      null,
      2
    );

    fs.writeFileSync(filePath, payload, "utf8");
    return { ok: true, filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// استيراد / استرجاع نسخة احتياطية من ملف
ipcMain.handle("backup:import", async () => {
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: "اختر ملف النسخة الاحتياطية للاستعادة",
      properties: ["openFile"],
      filters: [{ name: "RuknSoft Backup (*.rkb, *.json)", extensions: ["rkb", "json"] }]
    });

    if (canceled || !filePaths || !filePaths.length) return { ok: false, canceled: true };

    const raw = fs.readFileSync(filePaths[0], "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return { ok: false, error: "ملف النسخة الاحتياطية غير صالح" };
    }

    // حفظ النسخة المستعادة فوراً في قاعدة البيانات الأساسية
    fs.writeFileSync(dbFilePath, JSON.stringify(parsed, null, 2), "utf8");
    return { ok: true, data: parsed };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// جلب معلومات مسار التخزين التلقائي للعرض في الواجهة
ipcMain.handle("backup:info", async () => {
  ensureStorageDirs();
  const files = fs.readdirSync(autoBackupDir).filter((f) => f.endsWith(".rkb"));
  return {
    dbFilePath,
    autoBackupDir,
    count: files.length
  };
});

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});