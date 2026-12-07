import { Component, ViewChild, Output, EventEmitter, OnInit, OnDestroy, Input, ChangeDetectionStrategy } from '@angular/core';
import { Subscription, Observable, Subject } from 'rxjs';
import { XummTypes } from 'xumm-sdk';
import { AccountInfoChanged, AccountObjectsChanged, XrplAccountChanged } from '../../utils/types';
import * as normalizer from '../../utils/normalizers'
import { isValidXRPAddress } from '../../utils/utils';
import { UntypedFormControl } from '@angular/forms';
import { DateAdapter } from '@angular/material/core';

@Component({
    selector: 'escrowcreate',
    templateUrl: './escrowcreate.html',
    styleUrls: ['./escrowcreate.css'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class EscrowCreateComponent implements OnInit, OnDestroy{

  constructor(private dateAdapter: DateAdapter<any>) {}

  @Input()
  accountInfoChanged: Observable<AccountInfoChanged>;

  @Input()
  accountObjectsChanged: Observable<AccountObjectsChanged>;

  @Input()
  transactionSuccessfull: Observable<any>;

  @Output()
  onPayload: EventEmitter<XummTypes.XummPostPayloadBodyJson> = new EventEmitter();

  @ViewChild('inpamount') inpamount;
  amountInput: string;

  @ViewChild('inpdestination') inpdestination;
  destinationInput: string;

  @ViewChild('inpcancelaftertime') inpcancelaftertime;
  cancelafterTimeInput: any;

  @ViewChild('inpfinishaftertime') inpfinishaftertime;
  finishafterTimeInput: any;

  @ViewChild('inppassword') password;
  passwordInput: string;

  originalAccountInfo:any;

  allAccountEscrows:any[];

  private accountInfoChangedSubscription: Subscription;
  private accountObjectsChangedSubscription: Subscription;
  private transactionSuccessfullSubscription: Subscription;
  escrowAccountChanged: Subject<XrplAccountChanged> = new Subject<XrplAccountChanged>();
  escrowsChanged: Subject<AccountObjectsChanged> = new Subject<AccountObjectsChanged>();

  isValidEscrow:boolean = false;
  validAmount:boolean = false;
  validAddress:boolean = false;
  validCancelAfter:boolean = false;
  validFinishAfter:boolean = false;
  validCondition:boolean = false;

  cancelAfterDateTime:Date;
  finishAfterDateTime:Date;

  finishAfterFormCtrl:UntypedFormControl = new UntypedFormControl();
  cancelAfterFormCtrl:UntypedFormControl = new UntypedFormControl();

  cancelDateInFuture:boolean = false;
  finishDateInFuture:boolean = false;
  cancelDateBeforeFinishDate:boolean = false;

  escrowYears:number = 0;
  maxSixDigits:boolean = false;

  dateTimePickerSupported:boolean = true;

  hidePw = true;

  accountReserve:number = 10000000;
  ownerReserve:number = 2000000;

  ngOnInit() {
    this.dateAdapter.setLocale(this.getUsersLocale("en"));
    this.accountInfoChangedSubscription = this.accountInfoChanged.subscribe(accountData => {
      //console.log("account info changed received")
      this.originalAccountInfo = accountData.info;

      this.accountReserve = accountData.accountReserve;
      this.ownerReserve = accountData.ownerReserve;

      if(this.originalAccountInfo && this.originalAccountInfo.Account && isValidXRPAddress(this.originalAccountInfo.Account)) {
        this.escrowAccountChanged.next({account: this.originalAccountInfo.Account, mode: accountData.mode});
      }

    });

    this.accountObjectsChangedSubscription = this.accountObjectsChanged.subscribe(accountObjects => {
      //console.log("account objects changed received")
      if(accountObjects && accountObjects.objects) {
        this.allAccountEscrows = accountObjects.objects.filter(object => object.LedgerEntryType === "Escrow");
        this.escrowsChanged.next({objects: this.allAccountEscrows, mode: accountObjects.mode});
      } else {
        this.allAccountEscrows = null;
        this.escrowsChanged.next({objects: null, mode: accountObjects.mode});
      }
    });

    this.transactionSuccessfullSubscription = this.transactionSuccessfull.subscribe(() => {
      this.clearInputs()
    });

    //this.dateTimePickerSupported = !(this.device && this.device.getDeviceInfo() && this.device.getDeviceInfo().os_version && (this.device.getDeviceInfo().os_version.toLowerCase().includes('ios') || this.device.getDeviceInfo().browser.toLowerCase().includes('safari') || this.device.getDeviceInfo().browser.toLowerCase().includes('edge')));
    this.dateTimePickerSupported = true;
  }

  ngOnDestroy() {
    if(this.accountInfoChangedSubscription)
      this.accountInfoChangedSubscription.unsubscribe();

    if(this.accountObjectsChangedSubscription)
      this.accountObjectsChangedSubscription.unsubscribe();

    if(this.transactionSuccessfullSubscription)
      this.transactionSuccessfullSubscription.unsubscribe();
  }

  getUsersLocale(defaultValue: string): string {
    if (typeof window === 'undefined' || typeof window.navigator === 'undefined') {
      return defaultValue;
    }
    const wn = window.navigator as any;
    let lang = wn.languages ? wn.languages[0] : defaultValue;
    lang = lang || wn.language || wn.browserLanguage || wn.userLanguage;
    return lang;
  }

  checkChanges() {
    //console.log("amountInput: " + this.amountInput);
    //console.log("destinationInput: " + this.destinationInput);
    
    //console.log("cancelAfterFormCtrl: " + this.cancelAfterFormCtrl);
    //console.log("finishafterTimeInput: " + this.finishafterTimeInput);

    if(this.finishAfterFormCtrl && this.finishAfterFormCtrl.value && this.finishafterTimeInput) {
      this.finishAfterDateTime = new Date(this.finishAfterFormCtrl.value.format("yyyy-MM-DD") + "T" + this.finishafterTimeInput.trim());    
    }
    else
      this.finishAfterDateTime = null;
    
    
    this.finishDateInFuture = this.finishAfterDateTime != null && this.finishAfterDateTime.getTime() < Date.now();
    this.validFinishAfter = this.finishAfterDateTime != null && this.finishAfterDateTime.getTime() > 0 && !this.finishDateInFuture;
    
    if(this.finishAfterDateTime)
      this.escrowYears = this.finishAfterDateTime.getFullYear() - (new Date()).getFullYear();
    else
      this.escrowYears = 0;

    if(this.cancelAfterFormCtrl && this.cancelAfterFormCtrl.value && this.cancelafterTimeInput) {
      this.cancelAfterDateTime = new Date(this.cancelAfterFormCtrl.value.format("yyyy-MM-DD") + "T" + this.cancelafterTimeInput.trim());    
    }
    else
      this.cancelAfterDateTime = null;

    this.cancelDateInFuture = this.cancelAfterDateTime != null && this.cancelAfterDateTime.getTime() < Date.now();
    this.validCancelAfter = this.cancelAfterDateTime != null && this.cancelAfterDateTime.getTime() > 0;
    
    if(this.validCancelAfter && this.validFinishAfter)
      this.cancelDateBeforeFinishDate = this.finishAfterDateTime.getTime() >= this.cancelAfterDateTime.getTime();
    else
      this.cancelDateBeforeFinishDate = false;

    if(this.amountInput) {
      //only one dot and max 6 decimals -> can be converted to drops exactly
      this.validAmount = normalizer.xrpToDrops(this.amountInput) != null;

      if(!this.validAmount) {
        this.maxSixDigits = this.amountInput.includes('.') && this.amountInput.split('.')[1].length > 6;
      } else {
        this.maxSixDigits = false;
      }
    }

    if(this.validAmount)
      this.validAmount = this.amountInput && parseFloat(this.amountInput) >= 0.000001 && !this.escrowBiggerThanAvailable();

    this.validAddress = this.destinationInput && this.destinationInput.trim().length > 0 && isValidXRPAddress(this.destinationInput.trim());

    this.validCondition = this.passwordInput && this.passwordInput.trim().length > 0;

    this.isValidEscrow = true;
    //check some fields first
    if(this.isFinishAfterDateSet() && !this.finishafterTimeInput)
      this.isValidEscrow = false;

    if(this.finishafterTimeInput && !this.validFinishAfter)
      this.isValidEscrow = false;

    if(this.isCancelAfterDateSet() && !this.cancelafterTimeInput)
      this.isValidEscrow = false;

    if(this.isValidEscrow && this.cancelafterTimeInput && !this.validCancelAfter)
      this.isValidEscrow = false;

    if(this.isValidEscrow && this.validAmount && this.validAddress && (this.validFinishAfter || this.validCondition)) {
      if(this.validCondition && !this.validFinishAfter && !this.validCancelAfter)
        this.isValidEscrow = false
    }
    else
      this.isValidEscrow = false;

    if(this.isValidEscrow && this.validFinishAfter && this.validCancelAfter) {
      if(this.cancelDateBeforeFinishDate || this.cancelDateInFuture || this.finishDateInFuture)
        this.isValidEscrow = false
    }

    //"cancelDateInFuture" is true when the cancel date is in the PAST. Never valid, also not for password only escrows
    if(this.isValidEscrow && this.validCancelAfter && this.cancelDateInFuture)
      this.isValidEscrow = false;

    //console.log("isValidEscrow: " + this.isValidEscrow);
  }

  isFinishAfterDateSet(): boolean {
    let date = new Date(this.finishAfterFormCtrl.value)
    return date != null && date.getTime() > 0;
  }

  isCancelAfterDateSet(): boolean {
    let date = new Date(this.cancelAfterFormCtrl.value)
    return date != null && date.getTime() > 0;
  }

  async resetFinishAfter() {
    this.finishAfterFormCtrl.reset();
    this.finishafterTimeInput = null;
    await this.checkChanges();
  }

  async resetCancelAfter() {
    this.cancelAfterFormCtrl.reset();
    this.cancelafterTimeInput = null;
    await this.checkChanges();
  }

  isValidDate(dateToParse: any): boolean {
    let datePicker = new Date(dateToParse);
    //console.log(datePicker);
    return datePicker.getHours() >= 0;
  }

  sendPayloadToXumm() {

    let xummPayload:XummTypes.XummPostPayloadBodyJson = {
      txjson: {
        TransactionType: "EscrowCreate"
      }, custom_meta: {
        instruction: ""
      }
    }

    if(this.escrowYears > 10) {
      xummPayload.custom_meta.instruction += "ATTENTION: Your XRP will be inaccessible for " + this.escrowYears + " years!\n\n";
    }

    if(this.destinationInput && this.destinationInput.trim().length>0 && isValidXRPAddress(this.destinationInput.trim())) {
      xummPayload.txjson.Destination = this.destinationInput.trim();
      xummPayload.custom_meta.instruction += "- Escrow Destination: " + this.destinationInput.trim();
    }

    let amountInDrops:string = normalizer.xrpToDrops(this.amountInput);

    if(this.amountInput && amountInDrops && parseFloat(this.amountInput) >= 0.000001) {
      xummPayload.txjson.Amount = amountInDrops;
      xummPayload.custom_meta.instruction += "\n- Escrow Amount: " + this.amountInput;
    }
 
    if(this.validCancelAfter) {
      xummPayload.txjson.CancelAfter = normalizer.utcToRippleEpocheTime(this.cancelAfterDateTime.getTime());
      xummPayload.custom_meta.instruction += "\n- Cancel After (UTC): " + this.cancelAfterDateTime.toUTCString();
    }

    if(this.validFinishAfter) {
      xummPayload.txjson.FinishAfter = normalizer.utcToRippleEpocheTime(this.finishAfterDateTime.getTime());
      xummPayload.custom_meta.instruction += "\n- Finish After (UTC): " + this.finishAfterDateTime.toUTCString();
    }

    if(this.validCondition) {
      let fulfillment_bytes:Buffer = Buffer.from(this.passwordInput.trim(), 'utf-8');

      
      import('five-bells-condition').then( conditionModule => {
        //five-bells-condition is a CommonJS/UMD bundle -> esbuild only exposes its exports via "default"
        const cryptoCondition:any = (conditionModule as any).default || conditionModule;
        let myFulfillment = new cryptoCondition.PreimageSha256();

        myFulfillment.setPreimage(fulfillment_bytes);

        let fulfillment = myFulfillment.serializeBinary().toString('hex').toUpperCase()
        //console.log('Fulfillment: ', fulfillment)
        //console.log('             ', myFulfillment.serializeUri())

        var condition = myFulfillment.getConditionBinary().toString('hex').toUpperCase()
        //console.log('Condition  : ', condition)
          // 'A0258020' + sha256(fulfillment_bytes) + '810102'
        //console.log('             ', myFulfillment.getCondition().serializeUri())

        //console.log()

        //console.log(
        //  'Fulfillment valid for Condition?      ',
        //    cryptoCondition.validateFulfillment(
        //    cryptoCondition.Fulfillment.fromBinary(Buffer.from(fulfillment, 'hex')).serializeUri(), 
        //    cryptoCondition.Condition.fromBinary(Buffer.from(condition, 'hex')).serializeUri()
        //  )
        //)

        xummPayload.txjson.Condition = condition
        xummPayload.custom_meta.instruction += "\n- With a password ✓"

        this.onPayload.emit(xummPayload);
      });      
    } else {
      this.onPayload.emit(xummPayload);
    }
  }

  getAvailableBalanceForEscrow(): number {
    if(this.originalAccountInfo && this.originalAccountInfo.Balance) {
      let balance:number = Number(this.originalAccountInfo.Balance);
      balance = balance - this.accountReserve; //deduct acc reserve
      balance = balance - (this.originalAccountInfo.OwnerCount * this.ownerReserve); //deduct owner count
      balance = balance - this.ownerReserve; //deduct account reserve for escrow
      balance = balance/1000000;

      if(balance >= 0.000001)
        return balance
      else
        return 0;
      
    } else {
      return 0;
    }
  }

  escrowBiggerThanAvailable(): boolean {
    return this.originalAccountInfo && this.amountInput && parseFloat(this.amountInput) > this.getAvailableBalanceForEscrow();
  }

  clearInputs() {
    this.destinationInput = this.amountInput = null;
    this.finishAfterFormCtrl.reset();
    this.cancelAfterFormCtrl.reset();
    this.cancelafterTimeInput = this.cancelAfterDateTime = null;
    this.finishafterTimeInput = this.finishAfterDateTime = null;

    this.cancelDateInFuture =  this.finishDateInFuture = this.cancelDateBeforeFinishDate = false;

    this.isValidEscrow = this.validAddress = this.validAmount = this.validCancelAfter = this.validFinishAfter = this.validCondition = false;

    this.passwordInput = null;
  }
}
