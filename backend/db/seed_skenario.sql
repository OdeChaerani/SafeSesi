-- SafeSesi: empat skenario katalog untuk database ONLINE, tanpa akun dan kelas uji.
-- Pemilik skenario adalah dua akun dosen yang sudah ada: Nadia dan Pak Hendra untuk dosen 1, Bu Rina dan
-- Sari untuk dosen 2. Ganti dua email di bawah (jangan di-commit) sebelum dijalankan di SQL Editor.
-- Aman diulang (skenario yang sudah ada dilewati). Isinya sama dengan bagian skenario di supabase/seed.sql.

SET search_path TO public, extensions;

DO $$
DECLARE
    v_email_dosen_1 constant text := 'GANTI-EMAIL-DOSEN-1';
    v_email_dosen_2 constant text := 'GANTI-EMAIL-DOSEN-2';
    v_dosen_1_id bigint;
    v_dosen_2_id bigint;
    v_nadia_id bigint;
    v_hendra_id bigint;
    v_rina_id bigint;
    v_sari_id bigint;
BEGIN
    SELECT id INTO v_dosen_1_id FROM public.users
    WHERE lower(email) = lower(v_email_dosen_1) AND role = 'lecturer' AND deleted_at IS NULL;
    SELECT id INTO v_dosen_2_id FROM public.users
    WHERE lower(email) = lower(v_email_dosen_2) AND role = 'lecturer' AND deleted_at IS NULL;
    IF v_dosen_1_id IS NULL OR v_dosen_2_id IS NULL THEN
        RAISE EXCEPTION 'Akun dosen tidak ditemukan. Isi v_email_dosen_1 dan v_email_dosen_2 dengan email dosen yang aktif.';
    END IF;

    -- =================================================================
    -- 2. SKENARIO 1: Nadia Maharani (SS-NAD-01), sesuai Ilustrasi final
    -- =================================================================
    SELECT id INTO v_nadia_id FROM public.scenarios WHERE title = 'Kewalahan membagi waktu';
    IF v_nadia_id IS NULL THEN
        INSERT INTO public.scenarios (title, owner_id, visibility, change_target)
        VALUES (
            'Kewalahan membagi waktu',
            v_dosen_1_id,
            'catalog'::public.scenario_visibility,
            'Membagi atau membatasi tanggung jawab tambahan agar sesuai dengan kemampuan dan waktu yang tersedia.'
        )
        RETURNING id INTO v_nadia_id;

        INSERT INTO public.scenario_personas (
            scenario_id, name, age, gender, education, occupation, marital_status,
            family_background, personality, communication_style, additional_background, avatar_file
        ) VALUES (
            v_nadia_id,
            'Nadia Maharani',
            19,
            'Perempuan',
            'Mahasiswi psikologi semester 3.',
            'Mahasiswi penuh waktu.',
            'Belum menikah.',
            'Tinggal bersama orang tua dan adik. Orang tua menghargai tanggung jawab akademik; kondisi ekonomi keluarga tidak menjadi fokus masalah.',
            'Menjaga komitmen, sulit menolak permintaan, dan khawatir mengecewakan orang lain.',
            'Pada awal pertemuan menjawab singkat dan berhati-hati; lebih elaboratif ketika merasa dipahami.',
            'Pertemanan dan pengalaman organisasi penting baginya. Rincian konflik yang langsung terkait masalah dicatat dalam Kasus.',
            'girl1.glb'
        );

        INSERT INTO public.scenario_cases (
            scenario_id, main_problem, history_impact, expectation_change_context, health_condition, initial_summary
        ) VALUES (
            v_nadia_id,
            'Nadia kewalahan membagi tanggung jawab pada dua kepanitiaan dan satu organisasi, sementara tugas kuliah juga perlu diselesaikan.',
            'Selama sekitar enam minggu, tenggat kegiatan dan tugas kuliah sering berdekatan. Tidur berkurang, dua tugas kuliah terlambat, dan Nadia lebih mudah kesal serta sulit fokus.',
            'Harapan awal: tetap terlibat dalam kegiatan organisasi yang memberi pertemanan dan pengalaman belajar tanpa membuat kuliah keteteran. Konteks perubahan perilaku: membagi atau membatasi tanggung jawab tambahan agar sesuai dengan kemampuan dan waktu yang tersedia.',
            'Tidak ada informasi kesehatan khusus. Kelelahan dijelaskan sebagai dampak kesibukan, bukan diagnosis.',
            'Nadia, 19 tahun, mahasiswi psikologi semester 3. Ia aktif di dua kepanitiaan dan satu organisasi, dan belakangan merasa kewalahan membagi waktu dengan kuliah. Ia datang untuk membicarakannya.'
        );

        INSERT INTO public.scenario_hidden_facts (scenario_id, code, short_title, fact, sort_order, min_disclosure_level)
        VALUES
            (v_nadia_id, 'H1', 'Kekhawatiran terhadap penilaian teman', 'Nadia takut dianggap tidak serius atau tidak dapat diandalkan jika meminta pengurangan tanggung jawab atau menolak tugas tambahan.', 1, 'medium'::public.disclosure_level),
            (v_nadia_id, 'H2', 'Pengalaman komentar kurang kompak', 'Pada kepanitiaan sebelumnya, seorang teman pernah menyebut Nadia kurang kompak ketika ia tidak dapat membantu karena tugas kuliah.', 2, 'medium'::public.disclosure_level),
            (v_nadia_id, 'H3', 'Pengalaman meminta bantuan desain', 'Pada acara sebelumnya, Nadia pernah meminta bantuan desain dan teman bersedia membantu. Pada kepanitiaan saat ini, ia belum meminta bantuan.', 3, 'medium'::public.disclosure_level),
            (v_nadia_id, 'H4', 'Orang tua mempertanyakan tanggung jawab yang tidak dituntaskan', 'Nadia pernah merasa bersalah setelah orang tua mempertanyakan tanggung jawab yang tidak ia tuntaskan.', 4, 'high'::public.disclosure_level),
            (v_nadia_id, 'H5', 'Bagian yang disukai dan yang melelahkan', 'Nadia sebenarnya menyukai pekerjaan desain dan publikasi di kepanitiaan, dan itu alasan utama ia bertahan. Yang menguras tenaganya adalah rapat yang panjang serta urusan administrasi yang ia terima karena tidak enak menolak. Ia belum pernah memisahkan kedua hal itu dalam pikirannya dan hanya mengungkapkannya bila lawan bicara menanyakan apa yang paling ia nikmati dari kegiatannya.', 5, 'medium'::public.disclosure_level),
            (v_nadia_id, 'H6', 'Kakak tingkat yang berani mundur', 'Nadia mengagumi seorang kakak tingkat yang pernah mundur dari satu kepanitiaan dan tetap dihormati oleh teman-temannya. Nadia ingin bisa seperti itu, tetapi tidak yakin teman-temannya akan memperlakukannya dengan cara yang sama. Ia merasa dirinya berbeda dan khawatir dicap tidak bertanggung jawab. Ia belum menceritakan hal ini kepada siapa pun.', 6, 'high'::public.disclosure_level);

        INSERT INTO public.scenario_initial_states (
            scenario_id, emotion_type, emotion_cause, disclosure_level, disclosure_trigger,
            reasons_to_change, reasons_to_maintain, ambivalence_lean, discord_present, discord_context, discord_response
        ) VALUES (
            v_nadia_id,
            'Cemas dan kewalahan',
            'Tenggat kuliah serta kegiatan organisasi bertumpuk.',
            'guarded'::public.disclosure_level,
            'Awal sesi; bersedia membicarakan kesibukan, belum langsung menyampaikan kekhawatiran pribadi.',
            'Ingin beban berkurang agar kuliah tidak keteteran.',
            'Ingin tetap terlibat dalam kegiatan yang bermakna.',
            'both'::public.ambivalence_lean,
            false,
            NULL,
            NULL
        );
    END IF;

    -- =================================================================
    -- 3. SKENARIO 2: Hendra Saputra (Pak Hendra) (SS-HEN-01), sesuai Ilustrasi final
    -- =================================================================
    SELECT id INTO v_hendra_id FROM public.scenarios WHERE title = 'Diminta berhenti merokok';
    IF v_hendra_id IS NULL THEN
        INSERT INTO public.scenarios (title, owner_id, visibility, change_target)
        VALUES (
            'Diminta berhenti merokok',
            v_dosen_1_id,
            'catalog'::public.scenario_visibility,
            'Mengurangi atau menghentikan kebiasaan merokok.'
        )
        RETURNING id INTO v_hendra_id;

        INSERT INTO public.scenario_personas (
            scenario_id, name, age, gender, education, occupation, marital_status,
            family_background, personality, communication_style, additional_background, avatar_file
        ) VALUES (
            v_hendra_id,
            'Hendra Saputra (Pak Hendra)',
            40,
            'Laki-laki',
            'Lulusan SMK jurusan otomotif; detail riwayat sekolah tidak menjadi fokus skenario.',
            'Pemilik bengkel motor kecil.',
            'Menikah.',
            'Tinggal bersama istri dan seorang anak laki-laki berusia 8 tahun. Istrinya beberapa kali meminta ia berhenti merokok dan sering mengingatkannya, termasuk di depan orang lain.',
            'Mandiri, terbiasa memutuskan sendiri, dan mudah bersikap defensif ketika merasa diatur atau digurui.',
            'Ringkas dan lugas; kadang bercanda untuk menghindari topik berat; menjawab lebih panjang ketika lawan bicara tidak terdengar menggurui.',
            'Merokok sejak masa SMK. Rekan kerja di bengkel juga merokok, dan waktu istirahat selama bekerja singkat.',
            'man1.glb'
        );

        INSERT INTO public.scenario_cases (
            scenario_id, main_problem, history_impact, expectation_change_context, health_condition, initial_summary
        ) VALUES (
            v_hendra_id,
            'Istri Pak Hendra memintanya berhenti merokok, sedangkan ia sendiri belum yakin perlu atau sanggup berubah sekarang.',
            'Pak Hendra merokok sekitar dua bungkus per hari sejak masa SMK. Ia mengakui rokok makin mahal, bajunya sering bolong terkena bara, dan rasanya tidak seenak dulu. Perdebatan dengan istri membuatnya merasa dinasihati dan dikontrol.',
            'Harapan awal: belum meminta rencana berhenti; ingin diperlakukan sebagai orang yang memutuskan sendiri. Konteks perubahan perilaku: mengurangi atau menghentikan kebiasaan merokok.',
            NULL,
            'Pak Hendra, 40 tahun, pemilik bengkel motor kecil. Ia datang karena istrinya meminta ia berhenti merokok.'
        );

        INSERT INTO public.scenario_hidden_facts (scenario_id, code, short_title, fact, sort_order, min_disclosure_level)
        VALUES
            (v_hendra_id, 'H1', 'Pengalaman mencoba berhenti merokok', 'Pak Hendra pernah mencoba berhenti dua sampai tiga hari. Ia menjadi uring-uringan dan memarahi karyawan bengkelnya, lalu kembali merokok.', 1, 'medium'::public.disclosure_level),
            (v_hendra_id, 'H2', 'Kekhawatiran saat tidak merokok', 'Ia takut tidak kuat menahan gelisah dan mudah marah jika berhenti, baik di bengkel maupun di rumah. Ia juga tidak mau memakai obat atau permen bantu karena tidak ingin bergantung pada hal lain.', 2, 'medium'::public.disclosure_level),
            (v_hendra_id, 'H3', 'Kekhawatiran terhadap napas dan kesehatan', 'Belakangan ia mudah sesak napas ketika mendorong motor atau naik tangga. Ia khawatir itu tanda kesehatannya memburuk, tetapi gengsi mengakuinya pada istrinya.', 3, 'high'::public.disclosure_level),
            (v_hendra_id, 'H4', 'Anak menyembunyikan korek', 'Anak laki-lakinya yang berusia 8 tahun pernah menyembunyikan korek apinya dan bilang bajunya bau rokok. Pak Hendra menanggapinya dengan bercanda di depan anaknya, tetapi sebenarnya merasa tersentuh dan tidak enak hati. Ia tidak menceritakan kejadian ini kepada istrinya.', 4, 'high'::public.disclosure_level),
            (v_hendra_id, 'H5', 'Hitungan uang rokok', 'Pak Hendra pernah iseng menghitung uang rokok selama sebulan, dan jumlahnya cukup untuk membeli kompresor bengkel yang sudah lama ia incar. Ia belum memikirkan untuk mengubah kebiasaannya karena hal itu, dan hanya mengungkapkannya bila lawan bicara bertanya dengan tulus tentang hal yang ia pedulikan, seperti bengkelnya.', 5, 'medium'::public.disclosure_level),
            (v_hendra_id, 'H6', 'Ritual ngopi dan merokok bersama', 'Merokok bagi Pak Hendra adalah momen akrab dengan pelanggan dan rekan bengkel saat istirahat sambil ngopi. Ia khawatir kehilangan keakraban itu dan merasa canggung bila harus duduk bersama tanpa merokok. Hal ini menjadi alasan ia ragu berhenti, bukan sekadar soal ketagihan.', 6, 'medium'::public.disclosure_level);

        INSERT INTO public.scenario_initial_states (
            scenario_id, emotion_type, emotion_cause, disclosure_level, disclosure_trigger,
            reasons_to_change, reasons_to_maintain, ambivalence_lean, discord_present, discord_context, discord_response
        ) VALUES (
            v_hendra_id,
            'Kesal dan waspada',
            'Merasa kebiasaannya terus dipermasalahkan oleh istrinya.',
            'guarded'::public.disclosure_level,
            'Awal sesi; hanya bersedia mengakui kebiasaan merokok secara singkat di permukaan; belum membahas hal pribadi.',
            'Permintaan istri dan anak, serta rokok yang makin mahal dan kurang dinikmati (belum diungkapkan di awal).',
            'Rokok menjadi jeda kerja, dan ia tidak mau dipaksa.',
            'toward_status_quo'::public.ambivalence_lean,
            false,
            NULL,
            NULL
        );
    END IF;

    -- =================================================================
    -- 4. SKENARIO 3: Rina Kusumawati (SS-RIN-01), sesuai Ilustrasi final
    -- =================================================================
    SELECT id INTO v_rina_id FROM public.scenarios WHERE title = 'Sulit rutin bergerak';
    IF v_rina_id IS NULL THEN
        INSERT INTO public.scenarios (title, owner_id, visibility, change_target)
        VALUES (
            'Sulit rutin bergerak',
            v_dosen_2_id,
            'catalog'::public.scenario_visibility,
            'Memulai aktivitas berjalan kaki secara bertahap sesuai ketersediaan waktu.'
        )
        RETURNING id INTO v_rina_id;

        INSERT INTO public.scenario_personas (
            scenario_id, name, age, gender, education, occupation, marital_status,
            family_background, personality, communication_style, additional_background, avatar_file
        ) VALUES (
            v_rina_id,
            'Rina Kusumawati',
            36,
            'Perempuan',
            NULL,
            'Karyawan kantor dan ibu.',
            'Menikah.',
            'Tinggal bersama suami dan seorang anak. Pengasuhan serta jadwal kerja pasangan berpengaruh pada waktu luang.',
            'Bertanggung jawab terhadap pekerjaan dan keluarga, tetapi cenderung menyalahkan diri ketika kebiasaan baru tidak bertahan.',
            'Cukup terbuka mengenai kegiatan sehari-hari, namun ragu ketika membicarakan kegagalan atau penampilan tubuh.',
            'Lebih menikmati aktivitas santai yang dapat dilakukan bersama keluarga daripada aktivitas yang terasa seperti kewajiban.',
            'woman1.glb'
        );

        INSERT INTO public.scenario_cases (
            scenario_id, main_problem, history_impact, expectation_change_context, health_condition, initial_summary
        ) VALUES (
            v_rina_id,
            'Bu Rina ingin lebih aktif secara fisik, tetapi kesulitan menjaga kebiasaan berjalan atau olahraga ringan secara rutin.',
            'Pernah memulai jalan pagi selama beberapa minggu, lalu berhenti saat pekerjaan menumpuk. Ia cepat lelah ketika bermain bersama anak dan merasa kecewa pada diri sendiri.',
            'Harapan awal: menemukan aktivitas ringan yang sesuai dengan waktu, tenaga, dan kondisi keluarganya tanpa terbebani kewajiban setiap hari. Konteks perubahan perilaku: memulai aktivitas berjalan kaki secara bertahap sesuai ketersediaan waktu.',
            'Memperoleh anjuran umum untuk lebih banyak bergerak setelah pemeriksaan kesehatan kantor; tidak digunakan untuk menetapkan diagnosis.',
            'Bu Rina, 36 tahun, karyawan kantor dan ibu satu anak. Setelah pemeriksaan kesehatan kantor, ia dianjurkan lebih banyak bergerak, dan ia ingin lebih aktif tetapi merasa sulit menjaga kebiasaannya.'
        );

        INSERT INTO public.scenario_hidden_facts (scenario_id, code, short_title, fact, sort_order, min_disclosure_level)
        VALUES
            (v_rina_id, 'H1', 'Pengalaman berjalan bersama anak', 'Bu Rina menikmati jalan santai bersama anaknya pada akhir pekan karena bisa mengobrol tanpa terasa seperti kewajiban olahraga, serta ingin menjadi contoh aktif bagi anaknya.', 1, 'medium'::public.disclosure_level),
            (v_rina_id, 'H2', 'Dukungan keluarga dan jadwal pasangan', 'Waktu pagi dan sore terasa padat karena urusan anak, namun suaminya pernah menawarkan menemani atau bergantian menjaga anak bila jadwal kerjanya memungkinkan.', 2, 'medium'::public.disclosure_level),
            (v_rina_id, 'H3', 'Rasa kecewa karena kebiasaan jalan pagi terhenti', 'Bu Rina merasa gagal ketika kebiasaan jalan pagi sebelumnya terhenti saat pekerjaan menumpuk, sehingga ragu membuat janji target rutin baru.', 3, 'high'::public.disclosure_level);

        INSERT INTO public.scenario_initial_states (
            scenario_id, emotion_type, emotion_cause, disclosure_level, disclosure_trigger,
            reasons_to_change, reasons_to_maintain, ambivalence_lean, discord_present, discord_context, discord_response
        ) VALUES (
            v_rina_id,
            'Berharap dapat lebih aktif, sekaligus ragu dan lelah',
            'Waktu serta tenaga terbatas setelah bekerja.',
            'medium'::public.disclosure_level,
            'Awal sesi; bersedia menceritakan kendala sehari-hari dan pengalaman aktivitas sebelumnya ketika ditanya secara terbuka.',
            'Ingin tubuh lebih segar dan tidak cepat lelah saat bermain dengan anak.',
            'Kelelahan sepulang kerja dan takut gagal menjaga konsistensi.',
            'both'::public.ambivalence_lean,
            false,
            NULL,
            NULL
        );
    END IF;

    -- =================================================================
    -- 5. SKENARIO 4: Sari Wulandari (SS-SAR-01), sesuai Ilustrasi final
    -- =================================================================
    SELECT id INTO v_sari_id FROM public.scenarios WHERE title = 'Ragu melanjutkan kuliah';
    IF v_sari_id IS NULL THEN
        INSERT INTO public.scenarios (title, owner_id, visibility, change_target)
        VALUES (
            'Ragu melanjutkan kuliah',
            v_dosen_2_id,
            'catalog'::public.scenario_visibility,
            'Mencari informasi dan mendaftar kuliah kelas karyawan.'
        )
        RETURNING id INTO v_sari_id;

        INSERT INTO public.scenario_personas (
            scenario_id, name, age, gender, education, occupation, marital_status,
            family_background, personality, communication_style, additional_background, avatar_file
        ) VALUES (
            v_sari_id,
            'Sari Wulandari',
            28,
            'Perempuan',
            'Pernah kuliah di program studi administrasi sampai semester 5, lalu berhenti.',
            'Staf administrasi di sebuah toko bahan bangunan dengan jadwal kerja bergilir (shift).',
            'Belum menikah.',
            'Tinggal bersama ibu. Kakak laki-lakinya sudah lulus kuliah dan bekerja di kantor. Kondisi ekonomi keluarga cukup untuk kebutuhan sehari-hari, tetapi tidak berlebih.',
            'Tekun bekerja, jarang menyampaikan keinginannya sendiri, dan cenderung meremehkan kemampuan dirinya.',
            'Pada awal pertemuan menjawab singkat dan datar; lebih banyak bercerita ketika merasa didengarkan.',
            'Beberapa teman seangkatannya sudah lulus. Rincian yang langsung terkait masalah dicatat dalam Kasus.',
            'girl3.glb'
        );

        INSERT INTO public.scenario_cases (
            scenario_id, main_problem, history_impact, expectation_change_context, health_condition, initial_summary
        ) VALUES (
            v_sari_id,
            'Sari ingin melanjutkan kuliah yang terhenti, tetapi ragu apakah ia sanggup menjalaninya sambil bekerja.',
            'Sekitar empat tahun lalu Sari berhenti kuliah pada semester 5 karena biaya dan memilih bekerja. Pekerjaannya sekarang terasa tidak berkembang: tugas dan posisinya sama selama beberapa tahun, dan ia merasa tertinggal dari teman-temannya.',
            'Harapan awal: ingin tahu apakah melanjutkan kuliah mungkin dilakukan dan dapat membuat pekerjaannya lebih baik. Konteks perubahan perilaku: mencari informasi dan mendaftar kuliah kelas karyawan.',
            'Tidak ada informasi kesehatan khusus.',
            'Sari, 28 tahun, bekerja sebagai staf administrasi di sebuah toko. Beberapa tahun lalu ia berhenti kuliah, dan belakangan ia mulai memikirkan untuk kuliah lagi. Ia datang untuk membicarakan hal itu.'
        );

        INSERT INTO public.scenario_hidden_facts (scenario_id, code, short_title, fact, sort_order, min_disclosure_level)
        VALUES
            (v_sari_id, 'H1', 'Pertimbangan biaya dan waktu', 'Sari sudah menghitung kasar biaya kuliah kelas karyawan dan merasa tabungannya belum cukup. Ia juga khawatir penghasilannya berkurang jika jam kerjanya dikurangi untuk kuliah.', 1, 'medium'::public.disclosure_level),
            (v_sari_id, 'H2', 'Dukungan kakak', 'Kakaknya sudah lulus dan pernah menawarkan diri mencarikan informasi kelas karyawan. Sari belum menanggapi tawaran itu.', 2, 'medium'::public.disclosure_level),
            (v_sari_id, 'H3', 'Pernah membuka laman pendaftaran', 'Sari pernah membuka laman pendaftaran sebuah kampus, tetapi menutupnya sebelum selesai karena bingung harus mulai dari mana.', 3, 'medium'::public.disclosure_level),
            (v_sari_id, 'H4', 'Malu pernah berhenti kuliah dan takut gagal lagi', 'Sari malu karena dulu berhenti di tengah jalan. Ia takut gagal lagi dan dibandingkan dengan teman-temannya yang sudah lulus.', 4, 'high'::public.disclosure_level);

        INSERT INTO public.scenario_initial_states (
            scenario_id, emotion_type, emotion_cause, disclosure_level, disclosure_trigger,
            reasons_to_change, reasons_to_maintain, ambivalence_lean, discord_present, discord_context, discord_response
        ) VALUES (
            v_sari_id,
            'Ragu dan sedikit canggung',
            'Ingin membicarakan kuliah, tetapi belum yakin hal itu realistis.',
            'guarded'::public.disclosure_level,
            'Awal sesi; bersedia menyebutkan hal faktual tentang pekerjaan dan kuliahnya, belum menyampaikan perasaan pribadi.',
            'Ingin pekerjaan lebih baik dan menyelesaikan kuliah yang tertunda.',
            'Biaya, jadwal kerja bergilir, dan keraguan terhadap kemampuan diri.',
            'both'::public.ambivalence_lean,
            false,
            NULL,
            NULL
        );
    END IF;
END $$;

SELECT title, visibility FROM public.scenarios ORDER BY id;
