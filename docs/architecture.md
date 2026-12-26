# Kiến trúc

```mermaid
flowchart LR
  app[app/main.ts] --> ui[ui: HUD, bảng kính hiển vi]
  app --> scene[lab/LabScene]
  app --> engine[engine: vẽ, hậu kỳ, camera]
  scene --> chem[chem: bộ máy hóa học]
  scene --> bio[bio: thẩm thấu, quang học]
  scene --> physics[physics: Rapier]
  scene --> props[lab/props: dụng cụ, chất lỏng]
  scene --> room[lab/room: phòng nướng sẵn]
  blender[tools/blender] -. GLB .-> props
  blender -. GLB .-> room
```

## Thư mục

| Thư mục | Trách nhiệm | Không được biết tới |
|---|---|---|
| `src/chem` | Phản ứng, lượng chất, màu, động học | three, DOM |
| `src/bio` | Thẩm thấu, độ phóng đại, danh mục tiêu bản | three, DOM |
| `src/engine` | Renderer, hậu kỳ, camera, mức chất lượng | hóa học, dụng cụ |
| `src/physics` | Vật rắn, cầm/thả/ném | hóa học |
| `src/lab/data` | Bố trí, danh mục dụng cụ, thí nghiệm mẫu | |
| `src/lab/interaction` | Chuyển động tay (rót, xúc, nhỏ, khuấy) | hóa học |
| `src/lab/props`, `room` | Hình ảnh dụng cụ và phòng | |
| `src/lab/LabScene.ts` | Nối tất cả lại | |
| `src/ui` | HUD bằng DOM | three |

`layout.json` là nguồn toạ độ duy nhất, dùng chung cho Blender và trang web, nên mô hình và vùng va chạm không lệch nhau.

## Một lần rót

1. `PointerInput` báo bấm; `LabScene.apply` chọn thao tác.
2. `HandActions.pour` trả về các bước chuyển động. Mỗi phần nhỏ chảy tới nơi thì gọi `onFlow`.
3. `chem.mix` tính hỗn hợp mới từ đúng phần đó, nên màu đổi dần theo lượng thật.
4. `VesselVisuals.sync` vẽ lại từ kết quả của bộ máy. Hình ảnh không bao giờ chọn hiện tượng theo tên cặp chất.

## Tự nghiêng bình, vũng chất lỏng, loang màu

```mermaid
flowchart LR
  mouse[PointerInput<br/>Shift, chuột phải, lăn] --> hand[HandPour<br/>góc nghiêng, vị trí miệng]
  hand --> flow[pouring.ts<br/>góc + thể tích → mL/s]
  flow --> free[FreePour<br/>dòng đang rơi]
  free --> trace[LandingTracer<br/>tia Rapier]
  trace -->|miệng bình| vessel[addLiquid → chem.mix]
  trace -->|mặt bàn| puddle[Puddles → chem.mix]
  vessel -->|quá miệng| puddle
  fallen[Bình bị đổ] --> flow
```

- `vesselGeometry.heldMl(kind, tilt)` là lượng bình còn giữ được ở góc đó, tích phân từ mặt cắt thật. Phần dư chảy ra; cùng công thức cho bình trên tay và bình nằm đổ trên bàn.
- Chuột đi nhanh khi còn xa mép và chậm lại khi sắp chảy (`HandPour.gain`), nên chỉnh được cỡ vài mL.
- `Puddles` bắn tia Rapier quanh chỗ rơi để biết vật cản và mép, `puddleRadii` chia thể tích vào các hướng còn trống. Mỗi vũng là một `Mixture` nên phản ứng bằng cùng bộ máy.
- `Mixing` giữ hai màu: phần cũ và chỗ vừa rót. Màu chỗ vừa rót là `describe(mix(một ít dung dịch cũ, phần vừa rót))`, nên NaOH rơi vào axit có phenolphtalein ửng hồng tại chỗ rồi mất. Cả hai luôn tiến về màu cuối do bộ máy tính.
- `transfers` trong `LabScene` gom các phần nhỏ của một lần chảy để nhật ký chỉ có một dòng.

## Cầm và thả

1. `LabScene.takeAim` tìm nơi con trỏ nhắm: một bình, đèn, chậu rửa, hoặc chỗ trống do `Placement` chọn.
2. `canUse` cho biết vật có liên quan tới nơi đó không; `refusal` trả lý do nếu lúc này không được. Vòng xanh/đỏ (`DropGuide`), dòng hướng dẫn và lúc thả tay đều hỏi cùng hai hàm này nên không nói khác nhau.
3. Bình, chai, lọ được cầm thẳng đứng (trừ khi người dùng nghiêng) và chỉ đặt vào chỗ hợp lệ. Dụng cụ nhỏ (`loose` trong `catalog.ts`) do vật lý kéo nên ném được.

## Quyết định và lý do

- **Ánh sáng phòng nướng bằng Cycles (AO + lightmap).** Ánh dội trong phòng không tính nổi theo thời gian thực; bóng của đồ di chuyển vẫn tính trực tiếp. Lightmap đã chứa che khuất nên AO riêng chỉ để 0,4, để 1 thì các khe tối hai lần.
- **AO màn hình ở nửa độ phân giải kể cả mức Cao nhất.** So ảnh phóng to không thấy khác, nhanh hơn khoảng 50 ms mỗi khung trên UHD 630.
- **Kính là hai lớp.** Vật khúc xạ không nhìn thấy nhau trong Three.js, nên lớp khúc xạ vẽ trước, rồi chất lỏng, rồi lớp phản chiếu.
- **Chỉ vẽ khi có thay đổi.** `update()` trả về false thì engine nghỉ. Bóng nắng cả phòng chỉ vẽ lại khi mọi vật đã yên; lúc đang cầm đồ chỉ cập nhật bóng đèn bàn.
- **Vật đang cầm là cảm biến.** Dụng cụ do tay điều khiển không hất đổ thứ khác khi đi ngang qua; đặt xuống mới va chạm lại.
- **Ống nghiệm trong lỗ giá là vật cố định.** Lỗ giá giữ ống ở hai tầng nên va vào không đổ; chỉ khi có người cầm lên nó mới tự do lại.
- **Tự tính trọng tâm và quán tính (`massProperties.ts`).** Rapier 0.12 tính sai với bao lồi cỡ vài centimet: trọng tâm nút cao su nhỏ lệch 14–15 cm mỗi trục, nên nút treo lệch khỏi tay và lộn nhào khi rơi.
- **AO bỏ qua vật nhìn xuyên được.** Vật trong suốt không ghi độ sâu; để nó ghi pháp tuyến thì AO tính sai và làm kính ám nâu. Lớp dán sát mặt đặc đặt `userData.onSurface` để vẫn được tính.
- **Vũng nước không dùng transmission.** Nó phải thấy được qua thành cốc đứng trên vũng, mà vật khúc xạ không nhìn thấy nhau; nên vũng là lớp màu mỏng cộng lớp phản chiếu, vẽ trước kính. Đo trên UHD 630 không thấy khác thời gian khung hình khi ẩn hay hiện vũng.
- **Trục quay của kính hiển vi nằm trong GLB.** `build_microscope` đặt gốc mesh vào đúng trục mâm, trục ốc và trục núm dời lam; `ScopeMotion` chỉ tính góc nên sửa hình dáng không phải sửa code. Sau khi sửa: `npm run assets -- props --only microscope.glb`.
- **Chuyển động dưới kính là hàm của thời gian** (`src/bio/motion.ts`), không giữ trạng thái từng hạt, nên đổi vật kính hay dời lam kính vẫn ra đúng hình đó.
- **Tiêu bản vẽ một ô rồi lát, bằng CPU.** Ở vật kính 4× có khoảng 230.000 hồng cầu trong thị trường; vẽ từng tế bào từng làm sập tiến trình đồ họa của Chrome.
- **Tấm sứ trắng lót dưới cốc.** Mặt bàn đen làm mất màu dung dịch loãng; phòng thí nghiệm thật cũng lót nền trắng để quan sát.

## Thêm thí nghiệm mẫu

Thêm mục vào `src/lab/data/demos.ts`, rồi thêm ca kiểm tra lượng chất và hiện tượng vào `tests/lab/demos.test.ts`.
