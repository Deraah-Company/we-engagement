# WE Engagement — Monthly Recognition Platform

## تشغيل الموقع على GitHub Pages
1. ارفع محتويات مجلد `we-engagement` إلى Repository على GitHub (على فرع `main`).
2. ادخل إلى **Settings → Pages**.
3. اختر **Source: Deploy from a branch** → فرع `main` → المجلد `/ (root)` واضغط **Save** (أو استخدم GitHub Actions workflow الجاهز `.github/workflows/deploy.yml`).
4. الموقع يعمل مباشرة بدون Build Step، ومتصل بـ Firebase Firestore لمزامنة دليل الـ SPOC ومهام التواصل بين الفريق، بينما تظل ملفات الإكسل الخام (2,000+ صف) وملفات SMC محفوظة محلياً في المتصفح (IndexedDB).

## ملفات التجربة (`test-data/`)
- `WE_Top_Performance_Raw_2000.xlsx`: شيت Reporting خام وهمي (~2,050 صف) يشمل أقسام جاهزة وأقسام فيها تساوي (Conflicts).
- `WE_SMC_Emails_Return_2000.xlsx`: شيت رد SMC بالإيميلات لتجربة الـ VLOOKUP واستخراج شيت الـ Tool النهائي للمكرمين فقط.
- `WE_SPOCS_Directory_Sample.xlsx`: نموذج شيت الـ SPOC (متضمن خلايا مدمجة Merged Cells) لتجربة الرفع في صفحة دليل الـ SPOC.

> ملاحظة: قواعد Firestore الحالية في وضع الاختبار تنتهي في `2027-01-21`. لتحديثها لاحقاً استخدم قواعد الملف `firestore.rules` أو أضف صلاحيات حسب احتياجك.
