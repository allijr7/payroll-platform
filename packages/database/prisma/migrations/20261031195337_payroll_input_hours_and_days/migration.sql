-- AlterEnum
ALTER TYPE "PayrollInputKind" ADD VALUE 'UNPAID_LEAVE';

-- AlterTable
ALTER TABLE "payroll_inputs" ADD COLUMN     "multiplier" DECIMAL(3,1),
ADD COLUMN     "quantity" DECIMAL(6,2);
