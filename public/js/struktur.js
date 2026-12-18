/* Jajaran Struktur Trans Banyumas - data & render */
(function () {
  'use strict';

  const LEVELS = [
    {
      no: 1,
      title: 'Jajaran Pimpinan & Eksekutif (Direksi)',
      color: 'from-purple-700 to-purple-900',
      items: [
        { jabatan: 'Komisaris', peran: 'Perwakilan pemegang saham dari konsorsium 12 perusahaan angkutan lokal.', tugas: 'Melakukan pengawasan terhadap kebijakan direksi dan jalannya tata kelola perusahaan.' },
        { jabatan: 'Direktur Utama (Dirut)', peran: 'Pimpinan tertinggi operasional perusahaan.', tugas: 'Menetapkan kebijakan strategis, menjalin koordinasi dengan Pemerintah Kabupaten/Dinas Perhubungan Banyumas, serta mengevaluasi performa layanan armada secara keseluruhan.' },
        { jabatan: 'Direktur Operasional / Manajemen', peran: 'Pimpinan pelaksana harian perusahaan.', tugas: 'Mengoordinasikan kelancaran operasional harian armada bus serta kesiapan sumber daya manusia (SDM).' },
      ],
    },
    {
      no: 2,
      title: 'Tingkat Manajerial & Kepala Divisi',
      color: 'from-blue-700 to-blue-900',
      items: [
        { jabatan: 'Kepala Operasional', peran: 'Pengatur operasional lapangan.', tugas: 'Mengatur jadwal keberangkatan (ritase), pembagian koridor rute, pengawasan ketepatan waktu (headway), dan pengendalian lalu lintas bus di lapangan.' },
        { jabatan: 'Manajer / Koordinator Keselamatan (SMK)', peran: 'Pengelola Sistem Manajemen Keselamatan.', tugas: 'Mengelola SMK angkutan umum, memastikan standar kelaikan jalan armada, dan melakukan evaluasi keselamatan berkendara para pramudi.' },
        { jabatan: 'Kepala Bagian Keuangan & Administrasi', peran: 'Pengelola anggaran & administrasi.', tugas: 'Mengelola anggaran operasional, rekonsiliasi sistem pembayaran nontunai (cashless), serta menyusun laporan pertanggungjawaban dana subsidi operasional.' },
        { jabatan: 'Human Resources Development (HRD)', peran: 'Pengelola SDM (~220 pekerja).', tugas: 'Menangani rekrutmen, pelatihan pelayanan pelanggan (service excellence), penegakan kedisiplinan, dan administrasi kepegawaian.' },
      ],
    },
    {
      no: 3,
      title: 'Staf Kantor & Pengendali Operasional',
      color: 'from-teal-700 to-teal-900',
      items: [
        { jabatan: 'Staf Keuangan & Akuntansi (Accounting & Tax)', peran: 'Pengelola pembukuan & pajak.', tugas: 'Menangani pembukuan harian, pelaporan perpajakan perusahaan, dan administrasi penggajian (payroll) karyawan.' },
        { jabatan: 'Staf Administrasi & IT / Sistem', peran: 'Pengelola sistem & data.', tugas: 'Memantau live tracking GPS bus, pemeliharaan perangkat pembayaran elektronik (Tap on Bus), dan dukungan data aplikasi penumpang.' },
        { jabatan: 'Dispatcher / Pengatur Jadwal', peran: 'Pengatur jadwal di pool.', tugas: 'Bertugas di pool maupun titik keberangkatan awal untuk memastikan armada berangkat dan tiba sesuai jadwal koridor yang ditetapkan.' },
      ],
    },
    {
      no: 4,
      title: 'Tim Teknis & Pemeliharaan Armada',
      color: 'from-amber-700 to-amber-900',
      items: [
        { jabatan: 'Kepala Mekanik / Bengkel', peran: 'Pengawas bengkel pool.', tugas: 'Mengawasi jadwal perawatan berkala (preventive maintenance) dan perbaikan unit bus di bengkel pool terpadu.' },
        { jabatan: 'Mekanik & Teknisi', peran: 'Pelaksana perawatan.', tugas: 'Melakukan inspeksi harian (pre-trip inspection) pada mesin, sistem pengereman, kelistrikan, AC, dan komponen keselamatan bus sebelum armada beroperasi.' },
      ],
    },
    {
      no: 5,
      title: 'Petugas Lapangan & Keamanan',
      color: 'from-emerald-700 to-emerald-900',
      items: [
        { jabatan: 'Pengawas Lapangan / Inspektur', peran: 'Pengawas kedisiplinan pramudi.', tugas: 'Memantau kepatuhan dan kedisiplinan pramudi di sepanjang koridor rute serta memeriksa kelancaran naik-turun penumpang di halte-halte utama.' },
        { jabatan: 'Pramudi (Driver / Pengemudi)', peran: 'Ujung tombak layanan (>100 personel).', tugas: 'Mengemudikan bus sesuai koridor dan Standar Pelayanan Minimal (SPM), mencakup pramudi utama dan cadangan.' },
        { jabatan: 'Petugas Kebersihan (Cleaning Service / Cuci Bus)', peran: 'Pengelola kebersihan armada.', tugas: 'Menjaga kebersihan dan sanitasi interior maupun eksterior armada bus setelah jam operasional selesai di pool.' },
        { jabatan: 'Petugas Keamanan (Security)', peran: 'Pengamanan area kantor & pool.', tugas: 'Menjaga keamanan area kantor pusat, pool terpadu tempat parkir armada, dan ketertiban lingkungan kerja perusahaan.' },
      ],
    },
  ];

  const SINERGI = 'Dalam pengaturan lalu lintas di titik-titik halte padat, persimpangan utama, atau terminal, petugas lapangan Trans Banyumas bersinergi langsung dengan petugas Dinas Perhubungan (Dishub) Kabupaten Banyumas.';

  function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function render() {
    const root = document.getElementById('struktur-root');
    if (!root) return;
    let html = '';
    LEVELS.forEach((lvl) => {
      html += `
        <section class="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div class="bg-gradient-to-r ${lvl.color} px-5 py-3.5 text-white">
            <h3 class="font-extrabold text-base md:text-lg">${lvl.no}. ${esc(lvl.title)}</h3>
          </div>
          <div class="divide-y divide-slate-100">
            ${lvl.items.map((it) => `
              <div class="p-5">
                <div class="flex flex-col md:flex-row md:items-start gap-3">
                  <div class="md:w-1/3">
                    <p class="font-extrabold text-slate-900">${esc(it.jabatan)}</p>
                    <p class="text-xs text-slate-500 mt-1">${esc(it.peran)}</p>
                  </div>
                  <div class="md:w-2/3">
                    <p class="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">Tugas Pokok</p>
                    <p class="text-sm text-slate-700 leading-relaxed">${esc(it.tugas)}</p>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        </section>
      `;
    });
    html += `
      <section class="bg-amber-50 border border-amber-200 rounded-2xl p-5">
        <h3 class="font-extrabold text-amber-900 mb-2">Catatan Sinergi Eksternal</h3>
        <p class="text-sm text-amber-900 leading-relaxed">${esc(SINERGI)}</p>
      </section>
    `;
    root.innerHTML = html;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', render);
  } else {
    render();
  }
})();
