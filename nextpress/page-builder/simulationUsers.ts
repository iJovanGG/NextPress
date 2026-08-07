// A user the Simulated context modal can choose. Apart from the actions file so
// that the browser can read the page size: a server action file exports only functions.
export interface SimulationUser {
  id: string;
  name: string;
  email: string;
}

export const SIMULATION_USERS_PER_PAGE = 20;
