
import { GoogleGenAI } from "@google/genai";
import { Member, Transaction } from "../types";

const apiKey = process.env.API_KEY || '';
const ai = new GoogleGenAI({ apiKey });

export const analyzeStudentFinances = async (member: Member, transactions: Transaction[], settings: any): Promise<string> => {
  if (!apiKey) return "กรุณาตั้งค่า API Key เพื่อใช้งานฟีเจอร์ AI";

  const memberTransactions = transactions
    .filter(t => t.memberId === member.id)
    .slice(-10) // Last 10 transactions
    .map(t => `${t.type}: ${t.amount} บาท (${new Date(t.timestamp).toLocaleDateString('th-TH')})`)
    .join('\n');

  let roleContext = "";
  if (member.role === 'STUDENT') {
    roleContext = `นักเรียนชั้น ${member.group} เน้นเรื่องวินัยการออมและการใช้จ่ายที่เหมาะสมกับวัย`;
  } else if (member.role === 'TEACHER') {
    roleContext = `ครู/บุคลากร (สังกัด ${member.group}) เน้นเรื่องการวางแผนทางการเงินระยะยาว การจัดการหนี้สิน และการออมเพื่อความมั่นคง`;
  } else {
    roleContext = `กลุ่มอาชีพ (${member.group}) เน้นเรื่องการบริหารจัดการกองทุนกลุ่ม การปันผล หรือการลงทุนเพื่อต่อยอดอาชีพ`;
  }

  // Calculate total fixed deposit
  const totalFixedDeposit = member.fixedDeposits
    .filter(fd => fd.status === 'ACTIVE')
    .reduce((sum, fd) => sum + fd.amount, 0);

  const prompt = `
    คุณคือผู้เชี่ยวชาญด้านการเงินของธนาคารโรงเรียน
    
    ข้อมูลสมาชิก:
    ชื่อ: ${member.fullName}
    ประเภท: ${member.role === 'STUDENT' ? 'นักเรียน' : member.role === 'TEACHER' ? 'ครู/บุคลากร' : 'กลุ่มอาชีพ'}
    กลุ่ม/ชั้น: ${member.group}
    เงินฝากออมทรัพย์: ${member.balance.toLocaleString()} บาท
    เงินฝากประจำรวม: ${totalFixedDeposit.toLocaleString()} บาท
    เงินกองทุน CSR (บริจาค): ${member.csrBalance?.toLocaleString() || 0} บาท
    หนี้สินคงค้าง: ${member.loanBalance.toLocaleString()} บาท
    
    บริบทผู้รับคำแนะนำ: ${roleContext}

    รายการเคลื่อนไหวล่าสุด:
    ${memberTransactions}

    กรุณาวิเคราะห์และให้คำแนะนำสั้นๆ (ไม่เกิน 3-4 บรรทัด) โดยใช้ภาษาที่สุภาพ เป็นกันเอง และเหมาะสมกับสถานะของผู้รับคำแนะนำ (${member.role})
    หากมีหนี้สิน ให้แนะนำเรื่องการวางแผนชำระหนี้
    หากมีการฝากประจำ ให้ชื่นชมเรื่องการออมระยะยาว
    หากมีเงินกองทุน CSR ให้ชื่นชมเรื่องการมีจิตสาธารณะหรือแนะนำการใช้ประโยชน์เพื่อสังคม
    ตอบเป็นภาษาไทย
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });
    return response.text || "ไม่สามารถวิเคราะห์ข้อมูลได้ในขณะนี้";
  } catch (error) {
    console.error("Gemini Error:", error);
    return "เกิดข้อผิดพลาดในการเชื่อมต่อกับ AI";
  }
};