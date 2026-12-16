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

## เปิดหน้า Data Center บนเครื่อง Docker สำหรับการใช้งานเฉพาะเครื่อง

หากเครื่องยังไม่มีใบรับรอง HTTPS สำหรับ Data Center สามารถเปิดหน้าเว็บบน loopback ได้:

```powershell
docker compose -f compose.yaml -f deployment/compose.local.yaml up -d --no-deps --wait data-center
```

เปิด http://localhost:8082 บนเครื่องที่รัน Docker จากนั้นไปที่ **บัญชีผู้ใช้ → บัญชี HDC-Ticket** พอร์ตนี้รับเฉพาะการเข้าถึงจากเครื่องเดียวกัน สำหรับการเข้าถึงจากเครือข่ายบริษัทให้ใช้ [HTTPS deployment](../deployment/README.md) แทนและใช้ Compose หลักโดยไม่ใส่ไฟล์ local

## รายชื่อพนักงาน

เมนู **WORKSPACE → รายชื่อพนักงาน** ใช้ค้นหา กรอง เรียงข้อมูล และนำเข้าไฟล์ .xlsx โดยแสดงจำนวนที่จะเปลี่ยนก่อนยืนยัน ตอนสร้างบัญชี เมื่อกรอกรหัสพนักงาน ระบบจะเติมชื่อ อีเมล และ Username (รหัสพนักงานตัวพิมพ์เล็ก) ในช่องที่ยังว่าง

Ticket ใช้รหัสพนักงานค้นหาชื่อภาษาอังกฤษจากตาราง `employees` ถ้าไม่พบจะค้นจากบัญชี HDC-Ticket ไฟล์ Excel ต้องมีชีตที่มีหัวคอลัมน์ `Emp. ID` และ `Display Name` คอลัมน์อื่นที่เก็บเมื่อมีในไฟล์คือ ชื่อ-นามสกุล, Status, Site, Dep., Position, Job level, Start Date, FI Cost Center, Email และ CJ ID ส่วน Ticket อ่านได้เฉพาะชื่อภาษาอังกฤษและอีเมล (ถ้าไม่มีอีเมลในตาราง `employees` จะใช้อีเมลของบัญชี HDC-Ticket) การนำเข้าซ้ำจะเพิ่มคนใหม่และแก้ข้อมูลที่เปลี่ยนตามไฟล์ รวมถึงช่องที่ว่าง แต่ไม่ลบคนที่ไม่มีในไฟล์

ถ้าไฟล์มีชีตพนักงานหลายชีต เช่น `cdc_all_emp` และ `hdc_all_emp` ให้เลือกชีตในหน้าต่างยืนยันและนำเข้าทีละชีต ค่าเริ่มต้นคือชีตแรก หากคนเดียวกันอยู่หลายชีต ข้อมูลจากชีตที่นำเข้าหลังสุดจะถูกใช้ แถวที่ Emp. ID ไม่ครบ 8 ตัวจะถูกข้ามและแสดงให้ตรวจก่อนยืนยัน ส่วนค่า `N`, `N/A`, `-`, `Not Use` และ `Not Used` ในคอลัมน์ Email และ CJ ID ถือว่าไม่มีข้อมูล

นำเข้าผ่านคำสั่งแทนหน้าเว็บได้ดังนี้ เพิ่ม `--sheet=ชื่อชีต` เพื่อเลือกชีต

```powershell
docker compose cp "Example/HDC_Employee_Database_Dec-2026.xlsx" data-center:/tmp/employees.xlsx
docker compose exec data-center node backend/import-employees.cjs /tmp/employees.xlsx
docker compose exec data-center node backend/import-employees.cjs /tmp/employees.xlsx --apply
docker compose exec -u root data-center rm /tmp/employees.xlsx
```

คำสั่งที่สองแสดงจำนวนโดยยังไม่บันทึก ไฟล์มีข้อมูลส่วนบุคคลและไม่ควร commit เข้า Git
