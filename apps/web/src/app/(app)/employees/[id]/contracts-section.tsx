import { Alert, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@payroll/ui'
import type { ContractDto } from '@payroll/contracts'
import { suggestNextStart } from '../../../../lib/contract-dates'
import { AddContractForm } from './add-contract-form'
import { ContractRow } from './contract-row'

interface Props {
  employeeId: string
  hireDate: string
  contracts: ContractDto[] | null // null: they could not be loaded
  canEdit: boolean
}

export function ContractsSection({ employeeId, hireDate, contracts, canEdit }: Props) {
  return (
    <Card className="md:col-span-2">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Contracts</CardTitle>
        <CardDescription>Each period of employment on one set of terms. An employee&apos;s contracts never overlap.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {contracts === null ? (
          <Alert variant="error">The contracts could not be loaded right now.</Alert>
        ) : (
          <>
            {contracts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No contracts yet.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {contracts.map((contract) => (
                  <ContractRow key={contract.id} contract={contract} employeeId={employeeId} canEdit={canEdit} />
                ))}
              </ul>
            )}
            {canEdit && (
              <AddContractForm
                employeeId={employeeId}
                suggestedStart={suggestNextStart(contracts, hireDate)}
                hasContracts={contracts.length > 0}
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}