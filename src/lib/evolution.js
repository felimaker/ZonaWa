import { supabase } from './supabase'

async function invokeEvolutionProxy(payload) {
  const { data, error } = await supabase.functions.invoke('evolution-proxy', {
    body: payload,
  })

  if (error) {
    throw new Error(error.message || 'Error al comunicarse con el proxy de Evolution API')
  }
  if (data?.error) {
    throw new Error(data.error)
  }
  return data
}

export async function createInstance(instanceName) {
  return invokeEvolutionProxy({ action: 'createInstance', instanceName })
}

export async function getInstanceQR(instanceName) {
  return invokeEvolutionProxy({ action: 'getInstanceQR', instanceName })
}

export async function logoutInstance(instanceName) {
  return invokeEvolutionProxy({ action: 'logoutInstance', instanceName })
}

export async function sendTextMessage(instanceName, number, text) {
  return invokeEvolutionProxy({ action: 'sendTextMessage', instanceName, number, text })
}

export async function setWebhook(instanceName, webhookUrl) {
  return invokeEvolutionProxy({ action: 'setWebhook', instanceName, webhookUrl })
}

export async function getConnectionState(instanceName) {
  return invokeEvolutionProxy({ action: 'getConnectionState', instanceName })
}
