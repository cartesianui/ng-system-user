import { CommonModule } from '@angular/common';
import { Directive, NO_ERRORS_SCHEMA, Type, forwardRef, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY } from 'rxjs';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR, ReactiveFormsModule } from '@angular/forms';
import { AppDialogService, ValidationService } from '@cartesianui/platform-common';
import {
  FeatureCheckerService, HttpErrorService, LocalizationService, MessageService, NotifyService, PermissionCheckerService,
  RequestCriteriaFactory, SessionService, SettingService, TenancyService, UiService
} from '@cartesianui/platform-core';
import { AuthorizationSandbox } from '@cartesianui/system-auth';
import { UserSandbox } from '../user.sandbox';
import { NATIONAL_ID_PERMISSION, User } from '../models';
import { CreateUserComponent } from './create/create.component';
import { EditUserComponent } from './edit/edit.component';

(globalThis as any).cartesian ??= {};

/** Stands in for the option pickers, which are not what is tested here. */
@Directive({
  selector: 'select-control, roles-lookup',
  standalone: true,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => PickerStub), multi: true }]
})
class PickerStub implements ControlValueAccessor {
  writeValue(): void {}
  registerOnChange(): void {}
  registerOnTouched(): void {}
}

const idle = { started: false, completed: false, failed: false };

function setup<T>(component: Type<T>, opts: { granted?: boolean; tenantAdmin?: boolean; user?: Record<string, unknown> }) {
  const sent: any[] = [];
  const sandbox = {
    userApps: () => EMPTY,
    user: {
      selected: signal(opts.user ? new User(opts.user) : undefined),
      updateState: () => idle, createState: () => idle, updateCompleted: () => false, createCompleted: () => false,
      clearRequestState: () => {}, getById: () => {},
      update: (_id: string, entity: any) => sent.push(JSON.parse(JSON.stringify(entity))),
      create: (entity: any) => sent.push(JSON.parse(JSON.stringify(entity)))
    }
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: UserSandbox, useValue: sandbox },
      { provide: AuthorizationSandbox, useValue: { role: { entities: () => [], getAll: () => {} } } },
      { provide: RequestCriteriaFactory, useValue: { create: () => ({ limit: () => ({ httpParams: () => ({}) }) }) } },
      { provide: PermissionCheckerService, useValue: { isGranted: (name: string) => !!opts.granted && name === NATIONAL_ID_PERMISSION } },
      { provide: SessionService, useValue: { isHostAdmin: false, isTenantAdmin: !!opts.tenantAdmin } },
      ...[LocalizationService, FeatureCheckerService, NotifyService, UiService, SettingService, MessageService, AppDialogService,
        TenancyService, ValidationService, HttpErrorService, Router, ActivatedRoute].map((provide) => ({ provide, useValue: {} }))
    ]
  });
  TestBed.overrideComponent(component, { set: { imports: [CommonModule, FormsModule, ReactiveFormsModule, PickerStub], schemas: [NO_ERRORS_SCHEMA] } });
  const fixture: ComponentFixture<any> = TestBed.createComponent(component) as any;
  fixture.detectChanges();
  const box = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[formControlName="nationalId"]');
  return { fixture, sent, box };
}

/** Changes the name and saves, as the operator would. */
function rename(form: any): void {
  form.formGroup.get('name').setValue('New Name');
  form.formGroup.get('name').markAsDirty();
  form.onUpdate();
}

const person = { id: 'e1', name: 'Sample Person' };

describe('National ID on the User edit form', () => {
  it('hidden and never sent when the API left the number out', () => {
    const { fixture, sent, box } = setup(EditUserComponent, { user: person });

    expect(box()).toBeNull();
    rename(fixture.componentInstance);
    expect(sent.length).toBe(1);
    expect('nationalId' in sent[0]).withContext('a blank would be a wipe').toBeFalse();
    expect(sent[0].name).toBe('New Name');
  });

  it('shown, editable and sent with the permission', () => {
    const { fixture, sent, box } = setup(EditUserComponent, { granted: true, user: { ...person, nationalId: '35202-1' } });

    expect(box()!.value).toBe('35202-1');
    expect(box()!.readOnly).toBeFalse();
    fixture.componentInstance.formGroup.get('nationalId').setValue('35202-2');
    rename(fixture.componentInstance);
    expect(sent[0].nationalId).toBe('35202-2');
  });

  it('a tenant admin gets the box, also with no number saved yet', () => {
    const { box } = setup(EditUserComponent, { tenantAdmin: true, user: { ...person, nationalId: null } });

    expect(box()).not.toBeNull();
    expect(box()!.readOnly).toBeFalse();
  });

  it('with the permission an emptied box clears the number', () => {
    const { fixture, sent } = setup(EditUserComponent, { granted: true, user: { ...person, nationalId: '35202-1' } });

    fixture.componentInstance.formGroup.get('nationalId').setValue('');
    rename(fixture.componentInstance);
    expect(sent[0].nationalId).toBeNull();
  });

  it('the own record: shown read-only, not sent', () => {
    const { fixture, sent, box } = setup(EditUserComponent, { user: { ...person, nationalId: '35202-1' } });

    expect(box()!.value).toBe('35202-1');
    expect(box()!.readOnly).toBeTrue();
    rename(fixture.componentInstance);
    expect('nationalId' in sent[0]).toBeFalse();
  });

  it('with the permission but no number in the answer, nothing is sent over it', () => {
    const { fixture, sent, box } = setup(EditUserComponent, { granted: true, user: person });

    expect(box()).toBeNull();
    rename(fixture.componentInstance);
    expect('nationalId' in sent[0]).toBeFalse();
  });
});

describe('National ID on the User create form', () => {
  it('hidden and not sent without the permission', () => {
    const { fixture, sent, box } = setup(CreateUserComponent, {});

    expect(box()).toBeNull();
    fixture.componentInstance.formGroup.patchValue({ name: 'New Person', roleId: 'r1' });
    fixture.componentInstance.onSave();
    expect(sent.length).toBe(1);
    expect('nationalId' in sent[0]).toBeFalse();
  });

  it('shown and sent with it', () => {
    const { fixture, sent, box } = setup(CreateUserComponent, { granted: true });

    expect(box()).not.toBeNull();
    fixture.componentInstance.formGroup.patchValue({ name: 'New Person', roleId: 'r1', nationalId: '35202-1' });
    fixture.componentInstance.onSave();
    expect(sent[0].nationalId).toBe('35202-1');
  });
});
