import PDFDocument from 'pdfkit'
import type { PayrollLine, PayslipDto } from '@payroll/contracts'
import { kes, monthLabel, nairobiDate, pdfSafe } from './format.js'

const LEFT = 50
const RIGHT = 545
const WIDTH = RIGHT - LEFT
const AMOUNT_WIDTH = 150
const ROW_HEIGHT = 17
const GREY = '#555555'

// A payslip as a PDF, drawn from the figures stored when the run was calculated. Nothing is worked out here:
// every amount is printed as the engine produced it. Drawing it the same way every time (same date inside the
// file, same fonts) means the same payslip always produces byte-for-byte the same document.
export function renderPayslipPdf(payslip: PayslipDto): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
      info: {
        Title: `Payslip ${monthLabel(payslip.period)}`,
        Author: pdfSafe(payslip.employer.name),
        Creator: 'Payroll Management System',
        Producer: 'Payroll Management System',
        CreationDate: new Date(payslip.finalizedAt),
      },
    })
    const chunks: Buffer[] = []
    doc.on('data', (chunk: Buffer) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    const ensureRoom = (needed: number) => {
      if (doc.y + needed > 780) doc.addPage()
    }

    // One line: a label on the left, an amount on the right
    const row = (label: string, amount: string, options: { bold?: boolean; grey?: boolean; indent?: number } = {}) => {
      ensureRoom(ROW_HEIGHT)
      const y = doc.y
      doc.font(options.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(options.grey ? 9 : 10).fillColor(options.grey ? GREY : 'black')
      doc.text(pdfSafe(label), LEFT + (options.indent ?? 0), y, { width: WIDTH - AMOUNT_WIDTH - (options.indent ?? 0), lineBreak: false })
      doc.text(amount, RIGHT - AMOUNT_WIDTH, y, { width: AMOUNT_WIDTH, align: 'right', lineBreak: false })
      doc.y = y + ROW_HEIGHT
    }
    // "(not taxable)" only means something on an earning, so only earnings are marked
    const lines = (list: PayrollLine[], options: { minus?: boolean; markNonTaxable?: boolean } = {}) => {
      for (const line of list) {
        const label = options.markNonTaxable && line.isTaxable === false ? `${line.label} (not taxable)` : line.label
        row(label, `${options.minus ? '- ' : ''}${kes(line.amount)}`)
      }
    }
    const heading = (title: string) => {
      ensureRoom(40)
      doc.moveDown(0.6)
      doc.font('Helvetica-Bold').fontSize(11).fillColor('black').text(title, LEFT, doc.y, { lineBreak: false })
      doc.y += 4
      doc.moveTo(LEFT, doc.y + 12).lineTo(RIGHT, doc.y + 12).strokeColor('#999999').lineWidth(0.5).stroke()
      doc.y += 18
    }
    const rule = () => {
      doc.moveTo(RIGHT - AMOUNT_WIDTH - 40, doc.y).lineTo(RIGHT, doc.y).strokeColor('#bbbbbb').lineWidth(0.5).stroke()
      doc.y += 4
    }

    // ---- header ----
    doc.font('Helvetica-Bold').fontSize(16).fillColor('black').text(pdfSafe(payslip.employer.name), LEFT, 50, { width: WIDTH - 140, lineBreak: false })
    doc.font('Helvetica-Bold').fontSize(14).text('PAYSLIP', RIGHT - 140, 52, { width: 140, align: 'right', lineBreak: false })
    doc.font('Helvetica').fontSize(10).fillColor(GREY)
    doc.text(payslip.employer.kraPin ? `KRA PIN ${pdfSafe(payslip.employer.kraPin)}` : '', LEFT, 72, { width: WIDTH - 140, lineBreak: false })
    doc.text(monthLabel(payslip.period), RIGHT - 140, 72, { width: 140, align: 'right', lineBreak: false })
    doc.y = 100

    // ---- the employee ----
    const e = payslip.employee
    const details: [string, string][] = [
      ['Employee', e.name],
      ['Employee no', e.number],
      ['Job title', e.jobTitle ?? ''],
      ['Department', e.department ?? ''],
      ['KRA PIN', e.kraPin ?? ''],
      ['NSSF number', e.nssfNumber ?? ''],
      ['SHA number', e.shaNumber ?? ''],
    ]
    const top = doc.y
    details.forEach(([label, value], index) => {
      const column = index % 2
      const y = top + Math.floor(index / 2) * 16
      doc.font('Helvetica').fontSize(9).fillColor(GREY).text(label, LEFT + column * 250, y, { width: 80, lineBreak: false })
      doc.font('Helvetica-Bold').fontSize(10).fillColor('black').text(pdfSafe(value), LEFT + column * 250 + 82, y - 1, { width: 160, lineBreak: false })
    })
    doc.y = top + Math.ceil(details.length / 2) * 16 + 4

    // ---- pay ----
    heading('Earnings')
    lines(payslip.earnings, { markNonTaxable: true })
    lines(payslip.reductions, { minus: true })
    rule()
    row('Gross pay', kes(payslip.grossPay), { bold: true })

    // ---- deductions ----
    heading('Deductions')
    lines(payslip.statutory, { minus: true })
    row('Taxable pay', kes(payslip.taxablePay), { grey: true, indent: 12 })
    row('Tax on that pay', kes(payslip.taxBeforeRelief), { grey: true, indent: 12 })
    row('Personal relief', `- ${kes(payslip.personalRelief)}`, { grey: true, indent: 12 })
    row('PAYE', `- ${kes(payslip.paye)}`)
    lines(payslip.deductions, { minus: true })
    rule()
    row('Total deductions', `- ${kes(payslip.totalDeductions)}`, { bold: true })

    // ---- net pay ----
    ensureRoom(60)
    doc.y += 8
    const boxTop = doc.y
    doc.rect(LEFT, boxTop, WIDTH, 34).fillAndStroke('#eef2f7', '#999999')
    doc.fillColor('black').font('Helvetica-Bold').fontSize(13).text('NET PAY', LEFT + 12, boxTop + 10, { lineBreak: false })
    doc.text(kes(payslip.netPay), RIGHT - 12 - 200, boxTop + 10, { width: 200, align: 'right', lineBreak: false })
    doc.y = boxTop + 48

    // ---- employer ----
    heading('Paid by the employer on top (not taken from your pay)')
    row('NSSF (employer share)', kes(payslip.employerContributions.nssf), { grey: true })
    row('Affordable Housing Levy (employer share)', kes(payslip.employerContributions.housingLevy), { grey: true })

    // ---- footer ----
    ensureRoom(40)
    doc.y += 10
    doc.font('Helvetica').fontSize(8).fillColor(GREY)
    doc.text(`Produced from finalized payroll, ${nairobiDate(payslip.finalizedAt)}. This is a computer-generated payslip.`, LEFT, doc.y, { width: WIDTH, lineBreak: false })

    doc.end()
  })
}