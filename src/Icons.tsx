import { createContext, useContext } from 'react'
import {DumbbellLargeIcon as I00} from '@solar-icons/react/linear/dumbbell-large'
import {UsersGroupRoundedIcon as I01} from '@solar-icons/react/linear/users-group-rounded'
import {ChartSquareIcon as I02} from '@solar-icons/react/linear/chart-square'
import {DocumentsIcon as I03} from '@solar-icons/react/linear/documents'
import {Bag2Icon as I04} from '@solar-icons/react/linear/bag-2'
import {GiftIcon as I05} from '@solar-icons/react/linear/gift'
import {DumbbellLargeIcon as I10} from '@solar-icons/react/bold-duotone/dumbbell-large'
import {UsersGroupRoundedIcon as I11} from '@solar-icons/react/bold-duotone/users-group-rounded'
import {ChartSquareIcon as I12} from '@solar-icons/react/bold-duotone/chart-square'
import {DocumentsIcon as I13} from '@solar-icons/react/bold-duotone/documents'
import {Bag2Icon as I14} from '@solar-icons/react/bold-duotone/bag-2'
import {GiftIcon as I15} from '@solar-icons/react/bold-duotone/gift'
import {DumbbellLargeIcon as I20} from '@solar-icons/react/bold/dumbbell-large'
import {UsersGroupRoundedIcon as I21} from '@solar-icons/react/bold/users-group-rounded'
import {ChartSquareIcon as I22} from '@solar-icons/react/bold/chart-square'
import {DocumentsIcon as I23} from '@solar-icons/react/bold/documents'
import {Bag2Icon as I24} from '@solar-icons/react/bold/bag-2'
import {GiftIcon as I25} from '@solar-icons/react/bold/gift'
export const sets = [
  {Спортзал: I00, Группы: I01, Отчёты: I02, Документы: I03, Продажи: I04, Аренда: I05},
  {Спортзал: I10, Группы: I11, Отчёты: I12, Документы: I13, Продажи: I14, Аренда: I15},
  {Спортзал: I20, Группы: I21, Отчёты: I22, Документы: I23, Продажи: I24, Аренда: I25}
]
export const Style = createContext({index:1, select:(_i:number)=>{}})
export function IconOptions(){
  const {index, select}=useContext(Style)
  return <div className="options">
    <h3>Иконки меню и аренды</h3>
    {sets.map((set,i)=><button type="button" key={i} aria-pressed={i===index} onClick={()=>select(i)}>
      <span>{['Контурные','Двухтоновые','Сплошные'][i]}</span>
      {Object.values(set).map((Icon,j)=><Icon size={22} key={j}/>)}
    </button>)}
    <small>Solar Icons · 480 Design · CC BY 4.0</small>
  </div>
}
