import { describe, expect, it } from 'vitest'
import type { DadosExplicacao } from '../src/application/portas.js'
import { conferirExplicacao, textoPadrao } from '../src/infrastructure/ia/conferirExplicacao.js'

// US16: cálculo com 12, 6 e 20 minutos.
const dados: DadosExplicacao = {
  posto: 'Posto A',
  criterio: 'IA',
  tempoTotalMin: 38,
  tempoDeslocamentoMin: 12,
  tempoEsperaMin: 6,
  tempoRecargaMin: 20,
  nivelChegadaPct: 41,
  potenciaEfetivaKW: 60,
  desatualizado: false,
  notaAdequacao: 92,
  fatores: ['Usa os 60 kW que o seu carro aceita', 'Recarga rápida (DC)'],
  alternativa: { posto: 'Posto B', tempoTotalMin: 45 },
}

describe('conferirExplicacao (US16)', () => {
  it('aceita texto curto que só cita números do cálculo', () => {
    const texto = 'O Posto A é o mais adequado ao seu carro: usa os 60 kW que ele aceita. São 12 min de viagem, 6 de fila e 20 de recarga.'
    expect(conferirExplicacao(texto, [60, 12, 6, 20], dados)).toBeNull()
  })

  it('aceita a diferença para a alternativa (45 - 38 = 7)', () => {
    expect(conferirExplicacao('O Posto A fica pronto 7 min antes do Posto B.', [7], dados)).toBeNull()
  })

  it('recusa número que não existe no cálculo', () => {
    expect(conferirExplicacao('O Posto A leva 15 min de viagem.', [15], dados)).toMatch(/15/)
  })

  it('recusa número arredondado', () => {
    expect(conferirExplicacao('O Posto A leva cerca de 40 min no total.', [40], dados)).toMatch(/40/)
  })

  it('recusa quando numerosCitados traz número inventado, mesmo fora do texto', () => {
    expect(conferirExplicacao('O Posto A é o mais adequado.', [99], dados)).toMatch(/99/)
  })

  it('recusa mais de 3 frases', () => {
    const texto = 'O Posto A é bom. É rápido. Tem DC. Fica perto.'
    expect(conferirExplicacao(texto, [], dados)).toMatch(/frases/)
  })

  it('recusa mais de 280 caracteres', () => {
    expect(conferirExplicacao(`O Posto A ${'é ótimo '.repeat(40)}`, [], dados)).toMatch(/caracteres/)
  })

  it('recusa quando não cita o posto recomendado', () => {
    expect(conferirExplicacao('Este é o melhor posto para você.', [], dados)).toMatch(/posto/)
  })
})

describe('textoPadrao', () => {
  it('usa só os números do cálculo e diz o critério', () => {
    expect(textoPadrao(dados)).toBe(
      'Este posto é o mais adequado ao seu carro: 12 min de viagem, 6 min de espera e 20 min de recarga.',
    )
    expect(textoPadrao({ ...dados, criterio: 'TEMPO_TOTAL' })).toMatch(/^Este posto tem o menor tempo total/)
  })
})
