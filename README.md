# Phòng thí nghiệm Hóa – Sinh 3D

Phòng thí nghiệm ảo dựng theo ảnh `docs/reference/anh_phong.jpg`. Học sinh tự cầm chai, rót, nhỏ, xúc, khuấy, đun và soi kính hiển vi. Hiện tượng hóa học do một **bộ máy tính theo quy luật** quyết định (lượng chất, nồng độ, tốc độ, nhiệt), không phải kịch bản dựng sẵn.

## Chạy

Cần Node 20 trở lên và trình duyệt có WebGPU hoặc WebGL 2 (Chrome, Edge).

```bash
npm install
npm run dev        # mở địa chỉ hiện trên màn hình
npm test
npm run build      # kiểm tra kiểu rồi xuất trang tĩnh ra dist/
npm run preview    # chạy thử dist/
npm run chem -- mix "HCl 1M 10mL" "Na2CO3 0.5M 10mL"   # hỏi bộ máy hóa học từ dòng lệnh
```

## Cách dùng

| Thao tác | Kết quả |
|---|---|
| Kéo chai, lọ, cốc lên bình khác (hoặc bấm vật rồi bấm bình) | Rót theo "Lượng rót", nhỏ chỉ thị, xúc chất rắn |
| Đang kéo bình hoặc chai, giữ Shift (hay chuột phải) rồi rê ngang, hoặc lăn chuột | Tự nghiêng để rót: nghiêng nhiều chảy mạnh, nhả Shift là dựng thẳng (lăn chuột thì lăn ngược lại) |
| Kéo khăn qua vũng, hoặc bấm vào vũng | Lau; đưa khăn vào chậu để giặt |
| Gõ số vào ô "Lượng rót" | Rót đúng số đó, 0,5–250 mL (ống nghiệm tối đa 10 mL mỗi lần) |
| Kéo cốc, bình tam giác lên kiềng; kéo hộp diêm vào đèn | Đặt lên đun; châm đèn Bunsen |
| Kéo nút hoặc đũa lên miệng bình | Đậy; khuấy |
| Kéo ống nghiệm vào giá | Cắm vào lỗ trống gần con trỏ nhất |
| Kéo bình vào chậu rửa, hoặc nút "Đổ bỏ và rửa" | Đổ bỏ, tráng bằng nước vòi, trả về chỗ |
| Kéo tiêu bản lên kính hiển vi, hoặc bấm vào tiêu bản | Soi tiêu bản |
| Kéo ghế; bấm ghế hoặc phím C | Dời ghế; ngồi xuống, đứng dậy |
| Phím H hoặc "Ẩn giao diện" | Ẩn hết nút và bảng để xem cả phòng |
| Phím G, B, R, Esc | Thả rơi, bật/tắt đèn, đặt lại, trả đồ về chỗ |

Khi cầm một vật, **vòng xanh** hiện ở mọi nơi dùng được, vòng xanh đậm là chỗ sẽ nhận nếu thả tay; **vòng đỏ** là không được, lý do ghi ở góc dưới. Kéo vật ra sát mép màn hình thì góc nhìn tự lia theo.

**Chất lỏng**

- Bình nghiêng tới đâu chảy tới đó theo hình dạng thật: cốc chứa 100 mL phải nghiêng khoảng 62° mới chảy, bình tam giác khoảng 85°. Bình đậy nút thì không chảy.
- Rót trượt, rót quá miệng hay làm đổ bình thì chất lỏng thành vũng trên bàn. Vũng bị thành bục chặn lại, chảy qua mép thì rơi xuống mặt dưới, vẫn phản ứng với chất đổ thêm vào.
- Chất vừa rót để lại vệt màu tại chỗ rơi rồi tan dần; khuấy thì đều sau vài giây. Kết tủa đang lơ lửng chảy theo khi rót, đã lắng thì ở lại đáy.

## Nội dung

**Thí nghiệm mẫu Hóa** (định nghĩa ở `src/lab/data/demos.ts`)

| Thí nghiệm | Lượng chất | Hiện tượng |
|---|---|---|
| Trung hòa | 50 mL NaOH 0,1M + phenolphtalein, rót dần 50 mL HCl 0,1M | Hồng cho tới khi đủ 50 mL thì mất màu, pH 7 |
| Kết tủa PbI₂ | 25 mL Pb(NO₃)₂ 0,1M + 50 mL KI 0,1M | Vàng tươi đục cả cốc, lắng dần |
| Xúc tác MnO₂ | 50 mL H₂O₂ 3% + 0,2 g MnO₂ | Sủi O₂ mạnh rồi yếu dần, ấm lên, MnO₂ còn nguyên |
| Kẽm và axit | 50 mL HCl 1M + 0,5 g Zn | Bọt H₂ từ mặt kẽm, dung dịch không màu, hơi ấm |

**Sinh học:** 6 tiêu bản (biểu bì hành tím, niêm mạc miệng, khí khổng, nguyên phân, nấm men, máu) vẽ đúng tỉ lệ micromet, vật kính 4×/10×/40×, ốc tiêu cự, độ sáng. Vặn ốc hay đổi vật kính trên bảng thì ốc, mâm vật kính và bàn kính trên mô hình 3D cũng chuyển động theo. Kéo hình để dời lam kính; ảnh qua kính lộn ngược nên lam kính trên mô hình đi ngược chiều kéo, như kính thật. Lăn chuột để phóng to ảnh.

| Tiêu bản | Chuyển động (vật kính 40×) |
|---|---|
| Biểu bì hành | Hạt trôi theo dòng tế bào chất; co và phản co nguyên sinh khi nhỏ NaCl 10% / nước cất |
| Niêm mạc miệng | Vi khuẩn rung Brown, biên độ tính theo Stokes – Einstein |
| Khí khổng | Đóng trong NaCl 10%, mở lại trong nước cất (thấy từ 10×) |
| Nấm men | Rung, trôi theo thời gian thật; nảy chồi nhanh 120 lần |
| Nguyên phân, máu | Tiêu bản nhuộm là tế bào đã chết nên đứng yên; bấm "Diễn biến một tế bào" hoặc "Máu tươi" để xem chuyển động |

## Mức hình ảnh

Mặc định là **Cao nhất**; máy chậm được gợi ý đổi chứ không bị tự hạ. Đổi ở ô "Hình ảnh" hoặc `?q=low|medium|high`.

Đo trên Intel UHD 630, Chrome, cửa sổ 1536 px, góc nhìn bàn thí nghiệm khi vẽ liên tục:

| Mức | Thời gian mỗi khung | Khoảng FPS |
|---|---|---|
| Cao nhất | 75 ms | 13 |
| Vừa | 30 ms (đo ở góc toàn phòng) | 33 |
| Nhẹ | 18 ms | 55 |

Khi cảnh đứng yên, ứng dụng ngừng vẽ nên không tốn GPU.

## Dựng lại mô hình 3D

Mô hình đã dựng sẵn trong `public/models/`. Chỉ chạy lại khi sửa `tools/blender/*.py` hoặc `src/lab/data/layout.json`; cần Blender 4.5 (đặt biến `BLENDER` hoặc giải nén vào `.tools/`).

```bash
npm run assets -- props                                # ~1 phút
npm run assets -- room --size 2048 --samples 32        # ~5 phút
```

## Tài liệu thêm

- [docs/architecture.md](docs/architecture.md): cấu trúc thư mục, luồng dữ liệu, lý do các quyết định kỹ thuật
- [src/chem/README.md](src/chem/README.md): bộ máy hóa học và cách thêm chất

## Giới hạn đã biết

- Mới đo trên một máy (Intel UHD 630); chưa thử card rời và điện thoại.
- Đun và phản ứng chậm được tăng tốc so với thật để kịp quan sát trong giờ học; nước sôi không cạn bớt.
- Chất lỏng không phải mô phỏng thủy động lực: mặt thoáng luôn phẳng (không sóng sánh), vệt loang là hình vẽ theo mức độ trộn, vũng loang theo hình sao quanh chỗ rơi với bề dày 2 mm.
- Vũng không khô đi và không thấm; chất lỏng đổ lên lưới, giá ống nghiệm được coi là chảy thẳng xuống bàn. Đổ nước vào đèn đang cháy không làm tắt đèn.
- Vũng dùng màu trong suốt và lớp phản chiếu chứ không khúc xạ, vì vật khúc xạ không nhìn thấy nhau qua thành cốc.
- Hình tiêu bản là hình vẽ theo kích thước thật, không phải ảnh chụp.

Âm thanh đều là CC0, nguồn ghi trong `public/audio/ATTRIBUTION.md`.
