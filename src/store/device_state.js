export function createConfState() {
  return {
    adc: null,
    ntc: null,
    dio: null,
    inputs: [],
    outputs: [],
    opencollectors: [],
    onewire: null,
    rf433: null
  }
}

export function createSensorDataState() {
  const channel = () => ({
    state: {
      value: null
    },
    history: {
      name: null,
      timestamps: [],
      values: []
    }
  })

  return {
    opentherm: null,
    ai1: channel(),
    ai2: channel(),
    ntc1: channel(),
    ntc2: channel()
  }
}

export function createChartsState() {
  return {
    time: [],
    adc1: [],
    adc2: [],
    ntc1: [],
    ntc2: [],
    timeOw: [],
    ow: [],
    opentherm: {
      modulation: [],
      temperature: []
    }
  }
}
