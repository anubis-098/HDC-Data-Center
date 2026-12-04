# ย้ายบัญชี HDC-Ticket ไป HDC Data Center

Data Center เก็บบัญชี Ticket ใน SQLite ตาราง `ticket_accounts` หน้า **บัญชีผู้ใช้ → บัญชี HDC-Ticket** ใช้สร้างบัญชี แก้ข้อมูล เปลี่ยน Role เปิดหรือปิดใช้งาน และตั้งรหัสผ่านใหม่ โดยกำหนดอีเมลสำหรับบัญชีใหม่และให้เว้นรหัสพนักงานได้ บัญชีเดิมที่ยังไม่มีอีเมลจะนำเข้าได้และต้องกรอกอีเมลเมื่อแก้ข้อมูล ส่วน Role Department ต้องระบุ UUID ของแผนกที่มีอยู่ใน Ticket

Ticket ใช้ UUID เดิมกับงาน ประวัติ และแชท PostgreSQL เก็บสำเนาข้อมูลบัญชีเพื่อให้ส่วนเหล่านั้นทำงาน และปรับจาก Data Center ทุก 15 วินาที หน้า Account อ่านรายการจาก Data Center โดยตรง การเข้าสู่ระบบและการตรวจสิทธิ์ใช้บัญชีกลาง เมื่อแก้บัญชี ปิดใช้งาน หรือเปลี่ยนรหัสผ่าน เซสชันเดิมจะหมดสิทธิ์ในการตรวจครั้งถัดไป

## ขั้นตอนย้ายครั้งแรกบนเครื่องที่รัน Docker ทั้งสองโปรเจค

1. สำรองฐาน SQLite และ PostgreSQL หยุดการแก้ไขบัญชีฝั่ง Ticket ระหว่างย้าย และคง PostgreSQL ให้ทำงาน
2. สร้างกุญแจสุ่ม 32 ไบต์ในรูปเลขฐานสิบหก 64 ตัว เก็บที่ `.secrets/hdc-ticket.key` ใน Data Center ตั้ง `HDC_TICKET_ACCOUNT_KEY_SOURCE` ใน `.env` ของ Ticket ให้ชี้ไฟล์นี้ด้วยพาธจริง Compose จะเมานต์เฉพาะไฟล์กุญแจให้ Ticket API แบบอ่านอย่างเดียว ค่า `HDC_DATA_CENTER_URL` ใช้ `http://hdc-data-center:8082` บน Docker network `hdc-master-data` หากบริการอยู่คนละเครื่องให้ตั้ง URL ภายในที่ใช้ HTTPS
3. เริ่ม Data Center และสร้างอิมเมจ Ticket API จากซอร์สที่แก้แล้วโดยยังไม่สลับ API ตัวหลัก เมื่อ Data Center ทำงานและ PostgreSQL พร้อมแล้ว ให้รัน pipeline นี้จากโฟลเดอร์ Data Center บน Windows Command Prompt หรือ shell ที่ส่ง UTF-8 ตรง โดยใช้พาธ Compose ของ Ticket ตามที่ติดตั้ง

```cmd
docker compose -f D:/Code/HDC-Ticket/compose.yaml run --rm --no-deps -T api node --import tsx prisma/export-it-accounts.ts | docker compose exec -T data-center node backend/import-ticket-accounts.cjs
```

4. ตรวจจำนวน `inserted` และ `skipped` เทียบกับบัญชีเดิม และตรวจว่ามี Administrator ที่เปิดใช้งาน การรันซ้ำจะข้าม UUID ที่นำเข้าแล้ว และจะยกเลิกทั้งรอบหาก Username หรือรหัสพนักงานชนกับ UUID อื่น
5. เริ่ม Ticket API และเว็บด้วยอิมเมจใหม่ ทดสอบเข้าใช้ด้วยบัญชีเดิม เปิดหน้า Account และตรวจว่าชื่อกับ Role ตรงกับ Data Center ผู้ใช้ที่เข้าสู่ระบบก่อนสลับจะต้องเข้าใหม่

ข้อมูลใน pipeline มีแฮชรหัสผ่าน ควรส่งตรงระหว่างสองคำสั่งและจำกัดสิทธิ์เข้าถึงข้อมูลสำรอง รหัสผ่านเดิมยังใช้ได้ บัญชีที่เปลี่ยนแปลงหลังย้ายให้จัดการผ่านหน้า Account ของ Data Center
