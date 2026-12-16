-- AlterTable
ALTER TABLE "BudgetLineItem" ADD COLUMN     "sourceFiscalYear" INTEGER;

-- CreateIndex
CREATE INDEX "BudgetLineItem_sourceFiscalYear_idx" ON "BudgetLineItem"("sourceFiscalYear");
