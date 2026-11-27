import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TestKey } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { SelectorSupervisorComponent } from './selector-supervisor.component';

describe('SelectorSupervisorComponent', () => {
  function crear() {
    TestBed.configureTestingModule({ providers: [provideNoopAnimations()] });
    const f = TestBed.createComponent(SelectorSupervisorComponent);
    f.componentRef.setInput('opciones', [
      { id: 1, nombreCompleto: 'Ana Díaz', rol: 'SUPERVISOR' },
      { id: 2, nombreCompleto: 'Juan Pérez', rol: 'SUPERVISOR' }
    ]);
    f.componentRef.setInput('seleccionado', 2);
    f.detectChanges();
    return f;
  }

  async function preparar() {
    const f = crear();
    const elegidos: (number | null)[] = [];
    f.componentInstance.seleccion.subscribe((id) => elegidos.push(id));
    const campo = await TestbedHarnessEnvironment.loader(f).getHarness(MatAutocompleteHarness);
    return { f, campo, elegidos };
  }

  it('muestra el elegido, filtra al escribir y al cerrar sin elegir vuelve a mostrarlo', async () => {
    const { campo, elegidos } = await preparar();
    expect(await campo.getValue()).toBe('Juan Pérez');

    await campo.clear();
    await campo.enterText('diaz');
    const opciones = await campo.getOptions();
    expect(await Promise.all(opciones.map((o) => o.getText()))).toEqual(['Ana Díaz']);

    await (await campo.host()).sendKeys(TestKey.TAB); // salir del campo sin elegir
    expect(await campo.isOpen()).toBeFalse();
    expect(await campo.getValue()).toBe('Juan Pérez');
    expect(elegidos).toEqual([]);
  });

  it('al hacer clic en una coincidencia avisa ese supervisor', async () => {
    const { campo, elegidos } = await preparar();
    await campo.clear();
    await campo.enterText('ana');
    await campo.selectOption({ text: 'Ana Díaz' });
    expect(elegidos).toEqual([1]);
  });

  it('permite dejar la maquina sin supervisor', async () => {
    const { campo, elegidos } = await preparar();
    await campo.focus();
    await campo.selectOption({ text: 'Sin supervisor' });
    expect(elegidos).toEqual([null]);
  });
});
