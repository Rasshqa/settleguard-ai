# SheetJS CE

Arsip xlsx-0.20.3.tgz adalah paket resmi tanpa perubahan dari [CDN SheetJS](https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz). Lisensi Apache 2.0 ada di dalam arsip dan di SheetJS-LICENSE. Ikuti [panduan instalasi vendor](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/) saat memperbarui. npm ci memeriksa integritas SHA-512 di lockfile. Instalasi dari file lokal mempertahankan kebijakan npm yang membatasi unduhan tarball langsung.

npm audit tidak menjamin cakupan paket lokal. Periksa versi terhadap [advisory pertama](https://github.com/advisories/GHSA-4r6h-8v6p-xvw6) dan [advisory kedua](https://github.com/advisories/GHSA-5pgg-2g8v-p4x9). Tes xlsx-runtime memeriksa versi dan membaca workbook sintetis. Perubahan ini tidak menyelesaikan batas CPU dan isolasi workbook #14.
