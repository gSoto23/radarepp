import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  type Agreement,
  agreementSchema,
  type Billing,
  type BillingSettings,
  billingSettingsSchema,
  invoiceSchema,
  type PaymentInput,
  paymentInputSchema,
} from '@radarepp/schema';
import { AlsoForTeam, ForAdministrators } from '../access/access.guard.js';
import { Validate } from '../validate.js';
import { BillingService } from './billing.service.js';

@ForAdministrators()
@Controller('administration/billing')
export class BillingController {
  constructor(@Inject(BillingService) private readonly billing: BillingService) {}

  @AlsoForTeam('billing')
  @Get()
  read(): Promise<Billing> {
    return this.billing.read();
  }

  @Put('settings')
  @HttpCode(204)
  saveSettings(@Body(new Validate(billingSettingsSchema)) input: BillingSettings): Promise<void> {
    return this.billing.saveSettings(input);
  }

  @Put('agreements/:companyId')
  @HttpCode(204)
  agree(
    @Param('companyId', ParseUUIDPipe) companyId: string,
    @Body(new Validate(agreementSchema)) input: Agreement,
  ): Promise<void> {
    return this.billing.agree(companyId, input);
  }

  @AlsoForTeam('billing')
  @Put('charges/:id')
  @HttpCode(204)
  setInvoice(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new Validate(invoiceSchema)) { invoice }: { invoice: string },
  ): Promise<void> {
    return this.billing.setInvoice(id, invoice);
  }

  @Post('charges/:id/cancel')
  @HttpCode(204)
  cancel(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.billing.cancel(id);
  }

  @AlsoForTeam('billing')
  @Post('charges/:id/payments')
  @HttpCode(204)
  pay(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new Validate(paymentInputSchema)) input: PaymentInput,
  ): Promise<void> {
    return this.billing.pay(id, input);
  }

  @AlsoForTeam('billing')
  @Delete('payments/:id')
  @HttpCode(204)
  removePayment(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.billing.removePayment(id);
  }
}
