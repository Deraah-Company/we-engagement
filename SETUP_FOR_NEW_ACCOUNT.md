# إعداد الموقع على حساب Firebase و GitHub جديد

لو استلمت المجلد ده ومحتاج تربطه بحساب **Firebase** و **GitHub** جديد خاص بيك:

## 1. ربط Firebase الجديد
1. افتح الملف `js/config.js` وعدّل كائن `FIREBASE_CONFIG` بالبيانات بتاعة مشروعك الجديد من Firebase Console.
2. في Firebase Console → **Firestore Database** → تبويب **Rules**، انسخ محتوى الملف `firestore.rules` واضغط **Publish**:
```
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    match /we_engagement/{docId} {
      allow read, write: if true;
    }
    match /we_engagement_tasks/{taskId} {
      allow read, write: if true;
    }
  }
}
```
> لو محتاج حماية إضافية لاحقاً تقدر تربطها بـ Firebase Auth أو تاريخ محدد.

## 2. الرفع على GitHub Pages
1. أنشئ Repository جديد (Public) على حساب GitHub الخاص بيك.
2. ارفع محتويات المجلد بالكامل على فرع `main`.
3. من **Settings → Pages** اختر **Branch: `main`** و **Folder: `/ (root)`** ثم اضغط **Save**.
4. الموقع يعمل مباشرة بدون أي Build Step، وملفات التجربة جاهزة في مجلد `test-data/`.
